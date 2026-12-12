// The language servers of one session: started the first time a file needs
// one, kept until the session ends, and a failed start is reported once.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
	LspClient,
	StartError,
	type ClientOptions,
	type LspClientLike,
} from './client.ts';
import { hidden_names } from '@svarness/workspace-host/env';
import { inside } from '@svarness/workspace-host/paths';
import {
	language_id_of,
	file_language,
	server_for,
	workspace_root,
} from './servers.ts';

export type Use<T> =
	| { ok: true; value: T }
	// `quiet`: the user was told about this already.
	| {
			ok: false;
			message: string;
			quiet: boolean;
			unavailable?: string;
	  };

type Failure = { message: string; told: boolean };

export type SessionOptions = {
	cwd: string;
	hidden_env?: () => readonly string[];
	create_client?: (options: ClientOptions) => LspClientLike;
	read_file?: (path: string) => Promise<string>;
};

// What a language server needs to run; nothing else of the environment.
const server_env_keys = new Set([
	'PATH',
	'HOME',
	'USER',
	'LOGNAME',
	'SHELL',
	'LANG',
	'TERM',
	'TMPDIR',
	'TEMP',
	'TMP',
]);

function server_env(hidden?: readonly string[]) {
	const excluded = hidden_names(hidden);

	return Object.fromEntries(
		Object.entries(process.env).filter(
			([key]) =>
				(server_env_keys.has(key) || key.startsWith('LC_')) &&
				!excluded(key),
		),
	);
}

export class LspSession {
	readonly cwd: string;
	readonly #hidden: SessionOptions['hidden_env'];
	readonly #create: (options: ClientOptions) => LspClientLike;
	readonly #read: (path: string) => Promise<string>;
	readonly #clients = new Map<string, Promise<LspClientLike>>();
	readonly #failures = new Map<string, Failure>();

	constructor(options: SessionOptions) {
		this.cwd = options.cwd;
		this.#hidden = options.hidden_env;
		this.#create = options.create_client ?? ((o) => new LspClient(o));
		this.#read =
			options.read_file ?? ((path) => readFile(path, 'utf8'));
	}

	resolve(file: string) {
		return resolve(this.cwd, file);
	}

	// Whether a server handles the file, for filtering before any start.
	handles(file: string) {
		const path = this.resolve(file);

		return inside(this.cwd, path) && !!file_language(path);
	}

	// Opens the file, with its current text on disk, in the server for its
	// language, and runs `run` against it.
	async use<T>(
		file: string,
		run: (
			client: LspClientLike,
			uri: string,
			path: string,
		) => Promise<T>,
	): Promise<Use<T>> {
		const path = this.resolve(file);
		const language = file_language(path);

		if (!inside(this.cwd, path))
			return fail(`${path} is outside the workspace.`);

		if (!language)
			return fail(`No language server is set up for ${path}.`);
		const root = workspace_root(path, this.cwd);
		const key = `${language}\0${root}`;
		const failure = this.#failures.get(key);

		if (failure) return this.#again(language, failure);

		try {
			const client = await this.#client(key, language, root);
			const text = await this.#read(path);
			const uri = pathToFileURL(path).href;

			client.open(uri, text);

			return { ok: true, value: await run(client, uri, path) };
		} catch (error) {
			const failed = this.#failures.get(key);

			return failed
				? this.#again(language, failed)
				: fail(
						`${language} language server request failed for ${path}: ${error instanceof Error ? error.message : String(error)}`,
					);
		}
	}

	// A failed server is told once; after that the result is quiet.
	#again(language: string, failure: Failure): Use<never> {
		const told = failure.told;

		failure.told = true;

		return {
			ok: false,
			quiet: told,
			unavailable: failure.message,
			message: told
				? `The ${language} language server is unavailable (reported earlier).`
				: failure.message,
		};
	}

	async #start(options: ClientOptions) {
		const client = this.#create(options);
		await client.start();

		return client;
	}

	#client(key: string, language: string, root: string) {
		const existing = this.#clients.get(key);

		if (existing) return existing;
		const server = server_for(language)!;

		const started = this.#start({
			command: server.command,
			args: server.args,
			root_uri: pathToFileURL(root).href,
			language_id: language_id_of,
			env: server_env(this.#hidden?.()),
		}).catch((error) => {
			this.#clients.delete(key);
			this.#failures.set(key, {
				told: false,
				message: start_message(
					language,
					server,
					error instanceof Error ? error : new Error(String(error)),
				),
			});
			throw error;
		});

		this.#clients.set(key, started);

		return started;
	}

	// Stops every server, for when the session ends.
	async stop() {
		const started = [...this.#clients.values()];

		this.#clients.clear();
		await Promise.allSettled(
			started.map(async (client) => (await client).stop()),
		);
	}
}

const fail = (message: string): Use<never> => ({
	ok: false,
	message,
	quiet: false,
});

function start_message(
	language: string,
	server: { command: string; install_hint: string },
	error: Error,
) {
	const why =
		error instanceof StartError && error.code === 'ENOENT'
			? `${server.command} was not found on PATH`
			: error.message;

	return `The ${language} language server is unavailable: ${why}. ${server.install_hint} Not retried this session.`;
}
