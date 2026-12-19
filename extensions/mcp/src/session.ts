import {
	McpClient,
	StdioTransport,
	StreamableHttpTransport,
	createMcpToolName,
	mcpNamespace,
	mcpServerSummary,
	type McpTransport,
} from '@earendil-works/pi-mcp';
import {
	McpOAuthAuthorizationRequiredError,
	type McpAuthProvider,
	type OAuthChallenge,
} from '@earendil-works/pi-mcp/oauth';
import type { ExtensionTool, ExtensionPrivateFile } from 'svarness';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
	load_mcp,
	type McpFiles,
	type McpServer,
	type McpSource,
} from './config.ts';
import {
	exposed,
	tool_exposure,
	widest,
	type McpExposure,
} from './exposure.ts';
import { forget_mcp_sign_in } from './oauth-store.ts';
import {
	mcp_auth_provider,
	sign_in_mcp,
	type McpSignInUi,
} from './oauth.ts';
import { resource_tools } from './resources.ts';
import { save_mcp_enabled } from './save.ts';
import { mcp_tool } from './tools.ts';

export type ServerStatus = {
	name: string;
	source: McpSource;
	state:
		| 'connecting'
		| 'connected'
		| 'failed'
		| 'disabled'
		| 'sign-in';
	tools: number;
	exposure: McpExposure;
	error?: string;
};

type McpSessionOptions = {
	cwd: string;
	files: McpFiles;
	env?: Readonly<Record<string, string | undefined>>;
	version?: string;
	trusted?: () => boolean;
	oauth_file?: ExtensionPrivateFile;
	create_transport?: (server: McpServer) => McpTransport;
};

type Live = {
	server: McpServer;
	status: ServerStatus;
	client?: McpClient;
	tools: ExtensionTool[];
	auth?: McpAuthProvider;
	challenge?: OAuthChallenge;
};

function transport_of(
	server: McpServer,
	auth: McpAuthProvider | undefined,
): McpTransport {
	if (server.kind === 'stdio')
		return new StdioTransport({
			command: server.command,
			args: server.args,
			env: server.env,
			cwd: server.cwd,
		});

	return new StreamableHttpTransport({
		url: server.url,
		headers: server.headers,
		authProvider: auth,
	});
}

function auth_of(
	server: McpServer,
	oauth_file: ExtensionPrivateFile | undefined,
	live: Live,
) {
	if (server.kind !== 'http' || !server.oauth || !oauth_file) return;

	return mcp_auth_provider(
		oauth_file,
		{ name: server.name, url: server.url, settings: server.oauth },
		(challenge) => (live.challenge = challenge),
	);
}

export class McpSession {
	readonly #options: McpSessionOptions;
	readonly #servers = new Map<string, Live>();
	readonly #taken = new Set<string>();
	#problems: string[] = [];
	#untrusted: string[] = [];
	#settled: Promise<void> = Promise.resolve();
	#trusted: McpSessionOptions['trusted'];
	readonly #listeners = new Set<() => void>();

	constructor(options: McpSessionOptions) {
		this.#options = options;
		this.#trusted = options.trusted;
	}

	start(trusted = this.#trusted): Promise<void> {
		this.#trusted = trusted;
		const { cwd, files, env } = this.#options;
		const loaded = load_mcp(files, cwd, env, trusted?.() ?? false);

		this.#problems = loaded.problems;
		this.#untrusted = loaded.untrusted;

		for (const server of loaded.servers)
			this.#servers.set(server.name, {
				server,
				status: {
					name: server.name,
					source: server.source,
					state: server.enabled ? 'connecting' : 'disabled',
					tools: 0,
					exposure: server.exposures.exposure,
				},
				tools: [],
			});
		this.#changed();

		return (this.#settled = Promise.all(
			loaded.servers
				.filter((server) => server.enabled)
				.map((server) => this.#connect(server)),
		).then(() => undefined));
	}

	async trust_changed() {
		if (this.#untrusted.length) return this.restart();

		for (const { server } of this.#servers.values()) {
			if (
				server.source === 'project' ||
				server.project_override === 'requires_trust'
			)
				return this.restart();
		}
	}

	async restart(): Promise<void> {
		const closing = this.stop();
		await closing;

		if (this.#settled === closing) return this.start();
	}

	async #connect(server: McpServer) {
		const live = this.#servers.get(server.name)!;
		const { cwd, version = '0.0.0', oauth_file } = this.#options;

		const client = new McpClient({
			name: 'svarness',
			version,
			roots: [{ uri: pathToFileURL(cwd).href, name: basename(cwd) }],
			requestTimeoutMs: server.timeout_ms,
		});

		live.client = client;
		live.auth = auth_of(server, oauth_file, live);
		live.status = { ...live.status, state: 'connecting', tools: 0 };
		delete live.status.error;
		this.#changed();

		try {
			await client.connect(
				this.#options.create_transport?.(server) ??
					transport_of(server, live.auth),
			);
			const listed = await client.listTools();

			if (live.client !== client) return;

			const group = {
				name: mcpNamespace(server.name),
				summary: mcpServerSummary(
					server.description,
					client.instructions,
				),
			};

			live.tools = listed.flatMap((tool) => {
				const exposure = tool_exposure(server.exposures, tool.name);

				if (exposure === 'hidden') return [];

				const name = createMcpToolName(server.name, tool.name, (n) =>
					this.#taken.has(n),
				);

				this.#taken.add(name);

				const wrapped = mcp_tool(client, tool, name, server.name);

				if (exposure === 'direct') {
					wrapped.expandable = true;
					wrapped.label = name.replace(/^mcp__/, '');
				}

				return exposed(wrapped, exposure, group) ?? [];
			});
			live.status.state = 'connected';
			live.status.tools = live.tools.length;
			client.onClose(() => {
				if (live.client !== client) return;
				this.#drop_tools(live);
				live.status.state = 'failed';
				live.status.error = 'the connection closed';
				this.#changed();
			});
		} catch (error) {
			if (live.client !== client) return;

			if (error instanceof McpOAuthAuthorizationRequiredError)
				live.status.state = 'sign-in';
			else {
				live.status.state = 'failed';
				live.status.error =
					error instanceof Error ? error.message : String(error);
			}

			await client.close().catch(() => undefined);
		} finally {
			if (live.client === client) this.#changed();
		}
	}

	listen(fn: () => void): () => void {
		this.#listeners.add(fn);

		return () => void this.#listeners.delete(fn);
	}

	#changed() {
		for (const fn of this.#listeners) fn();
	}

	#drop_tools(live: Live) {
		for (const tool of live.tools) this.#taken.delete(tool.name);
		live.tools = [];
		live.status.tools = 0;
	}

	#live(name: string) {
		const live = this.#servers.get(name);

		if (!live)
			throw new Error(`No MCP server ${name}. /mcp lists them.`);

		return live;
	}

	async #close(live: Live) {
		const { client, auth } = live;

		live.client = undefined;
		this.#drop_tools(live);
		await client?.close().catch(() => undefined);
		await auth?.settled();
	}

	async reconnect(name: string) {
		const live = this.#live(name);
		const server = { ...live.server, enabled: true };
		live.server = server;
		const closing = this.#close(live);
		this.#changed();
		await closing;

		if (this.#servers.get(name) === live && live.server === server)
			await this.#connect(server);
	}

	async set_enabled(name: string, enabled: boolean) {
		const live = this.#live(name);

		const path = save_mcp_enabled(
			this.#options.files,
			live.server,
			enabled,
		);

		if (enabled) await this.reconnect(name);
		else {
			live.server = { ...live.server, enabled: false };
			live.status = { ...live.status, state: 'disabled' };
			delete live.status.error;
			const closing = this.#close(live);
			this.#changed();
			await closing;
		}

		return path;
	}

	#oauth(name: string) {
		const live = this.#live(name);
		const { server } = live;
		const file = this.#options.oauth_file;

		if (!file) throw new Error('MCP sign-in is not available here.');

		if (server.kind !== 'http')
			throw new Error(
				`${name} is a local server; it has no sign-in.`,
			);

		if (!server.oauth)
			throw new Error(`${name} sends its own Authorization header.`);

		return { live, file, server, settings: server.oauth };
	}

	check_sign_in(name: string) {
		this.#oauth(name);
	}

	async sign_in(name: string, ui: McpSignInUi) {
		const { live, file, server, settings } = this.#oauth(name);

		await sign_in_mcp(
			file,
			{ name, url: server.url, settings },
			ui,
			live.challenge,
		);
		await this.reconnect(name);
	}

	async sign_out(name: string) {
		const { live, file, server } = this.#oauth(name);
		const removed = await forget_mcp_sign_in(file, name, server.url);

		if (live.server.enabled) await this.reconnect(name);

		return removed;
	}

	get problems(): readonly string[] {
		return this.#problems;
	}

	get untrusted(): readonly string[] {
		return this.#untrusted;
	}

	status(): ServerStatus[] {
		return [...this.#servers.values()].map((live) => ({
			...live.status,
		}));
	}

	tools(): ExtensionTool[] {
		const live = [...this.#servers.values()].filter(
			(entry) => entry.status.state === 'connected',
		);

		const resourced = live.flatMap(({ client, server }) =>
			client?.serverCapabilities?.resources &&
			server.exposures.exposure !== 'hidden'
				? [
						{
							name: server.name,
							client,
							exposure: server.exposures.exposure,
						},
					]
				: [],
		);

		const exposure = widest(resourced.map((entry) => entry.exposure));

		return [
			...live.flatMap((entry) => entry.tools),
			...resource_tools(resourced).flatMap(
				(tool) => exposed(tool, exposure) ?? [],
			),
		];
	}

	stop(): Promise<void> {
		const closing = [...this.#servers.values()].map((live) =>
			this.#close(live),
		);

		this.#servers.clear();
		this.#taken.clear();

		const settled = Promise.all([this.#settled, ...closing]).then(
			() => undefined,
		);

		this.#settled = settled;
		this.#changed();

		return settled;
	}
}
