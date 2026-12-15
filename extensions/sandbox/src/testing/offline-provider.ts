// An offline provider for tests only, imported as
// `@svarness/sandbox/testing` and never from the registry in
// providers/index.ts, so the app cannot select it. Each sandbox is a
// folder under `folder`, and its commands run on this machine with a
// bare environment (no keys, no user Git config). Not isolation: nothing
// stops a command leaving its folder.
import type { ExtensionSandboxProvider } from '@svarness/domain/extension-sandbox';
import { spawn } from 'node:child_process';
import {
	mkdir,
	readFile,
	readdir,
	realpath,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { shell_read_file } from '../files.ts';
import type { ProviderOptions } from '../providers/index.ts';
import type {
	Sandbox,
	SandboxProvider,
	ShellOptions,
	ShellResult,
} from '../types.ts';

export type OfflineTestOptions = ProviderOptions & {
	/**
	 * `api`: the sandboxes have `upload` and `download`. `shell`: they do
	 * not, so files move by shell commands, as on a shell-only provider.
	 */
	transfer?: 'api' | 'shell';
	/** Restrict commands to a test image instead of probing the host. */
	path?: string;
};

function run_offline(
	root: string,
	home: string,
	path: string,
	command: string,
	options: ShellOptions = {},
): Promise<ShellResult> {
	const { signal, timeout_ms, on_output } = options;

	return new Promise((resolve, reject) => {
		signal?.throwIfAborted();

		const child = spawn('sh', ['-c', command], {
			cwd: root,
			env: {
				PATH: path,
				HOME: home,
				LANG: 'C.UTF-8',
				GIT_CONFIG_NOSYSTEM: '1',
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			detached: true,
		});

		let timed_out = false;

		const stop = () => {
			try {
				if (child.pid) process.kill(-child.pid, 'SIGKILL');
			} catch {
				/* the group has already gone */
			}
		};

		const timer =
			timeout_ms === undefined
				? undefined
				: setTimeout(() => {
						timed_out = true;
						stop();
					}, timeout_ms);

		signal?.addEventListener('abort', stop, { once: true });
		const stdout: Buffer[] = [];
		const stderr: Buffer[] = [];

		child.stdout.on('data', (chunk: Buffer) => {
			stdout.push(chunk);
			on_output?.(chunk.toString());
		});
		child.stderr.on('data', (chunk: Buffer) => {
			stderr.push(chunk);
			on_output?.(chunk.toString());
		});
		child.once('exit', stop);
		child.once('error', reject);
		child.once('close', (code) => {
			clearTimeout(timer);
			signal?.removeEventListener('abort', stop);
			resolve({
				stdout: Buffer.concat(stdout).toString(),
				stderr: Buffer.concat(stderr).toString(),
				exit_code: code,
				timed_out,
			});
		});
	});
}

export function create_offline_test_provider(
	options: OfflineTestOptions,
): SandboxProvider {
	const { folder: base, transfer = 'api' } = options;
	const path = options.path ?? process.env.PATH ?? '/usr/bin:/bin';

	async function open(name: string): Promise<Sandbox> {
		const folder = join(base, name);

		await mkdir(join(folder, 'work'), { recursive: true });
		await mkdir(join(folder, 'home'), { recursive: true });
		const root = await realpath(join(folder, 'work'));
		const home = join(folder, 'home');

		const sandbox: Sandbox = {
			name,
			root,
			shell: (command, shell_options) =>
				run_offline(root, home, path, command, shell_options),
			read_file: (path, max_bytes, signal) =>
				shell_read_file(sandbox, path, max_bytes, signal),
			stop: async () => {},
			destroy: () => rm(folder, { recursive: true, force: true }),
		};

		if (transfer === 'api') {
			sandbox.upload = async (path, content) => {
				await writeFile(path, content);
			};

			sandbox.download = (path) => readFile(path);
		}

		return sandbox;
	}

	return {
		id: 'offline-test',
		open,
		list: async () =>
			(await readdir(base).catch(() => [])).map((name) => ({ name })),
		exists: (name) =>
			stat(join(base, name)).then(
				() => true,
				() => false,
			),
		remove: (name) =>
			rm(join(base, name), { recursive: true, force: true }),
	};
}

/** A keyless provider for tests that pass entries to the plan or the setup. */
export const offline_test_entry: ExtensionSandboxProvider = {
	id: 'offline-test',
	label: 'Offline test provider',
	needs: 'Nothing; tests only.',
	image: 'image',
	image_required: false,
	networks: ['open'],
	check_sites: () => undefined,
	sizes: false,
	load: async () => create_offline_test_provider,
};
