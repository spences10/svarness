// The MCP servers of one session: connected in the background when it
// starts, kept until it ends. A server that fails is reported and does not
// stop the others.
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ExtraTool } from '@svarness/core';
import {
	McpClient,
	StdioTransport,
	StreamableHttpTransport,
	createMcpToolName,
	type McpTransport,
} from '@earendil-works/pi-mcp';
import {
	load_mcp,
	type McpFiles,
	type McpServer,
	type McpSource,
} from './config';
import { resource_tools } from './resources';
import { mcp_tool } from './tools';

export type ServerStatus = {
	name: string;
	source: McpSource;
	state: 'connecting' | 'connected' | 'failed' | 'disabled';
	tools: number;
	// Why it failed.
	error?: string;
};

export type McpSessionOptions = {
	cwd: string;
	files: McpFiles;
	env?: Readonly<Record<string, string | undefined>>;
	version?: string;
	// Tests give a transport to a fake server.
	create_transport?: (server: McpServer) => McpTransport;
};

type Live = {
	status: ServerStatus;
	client?: McpClient;
	tools: ExtraTool[];
};

function transport_of(server: McpServer): McpTransport {
	return server.kind === 'stdio'
		? new StdioTransport({
				command: server.command,
				args: server.args,
				env: server.env,
				cwd: server.cwd,
			})
		: new StreamableHttpTransport({
				url: server.url,
				headers: server.headers,
			});
}

export class McpSession {
	readonly #options: McpSessionOptions;
	readonly #servers = new Map<string, Live>();
	readonly #taken = new Set<string>();
	#problems: string[] = [];

	constructor(options: McpSessionOptions) {
		this.#options = options;
	}

	// Reads the config files and connects the enabled servers in the
	// background. The promise settles when every server has connected or
	// failed; the app does not wait for it.
	start(): Promise<void> {
		const { cwd, files, env } = this.#options;
		const loaded = load_mcp(files, cwd, env);

		this.#problems = loaded.problems;

		for (const server of loaded.servers)
			this.#servers.set(server.name, {
				status: {
					name: server.name,
					source: server.source,
					state: server.enabled ? 'connecting' : 'disabled',
					tools: 0,
				},
				tools: [],
			});

		return Promise.all(
			loaded.servers
				.filter((server) => server.enabled)
				.map((server) => this.#connect(server)),
		).then(() => undefined);
	}

	async #connect(server: McpServer) {
		const live = this.#servers.get(server.name)!;
		const { cwd, version = '0.0.0' } = this.#options;

		const client = new McpClient({
			name: 'svarness',
			version,
			roots: [{ uri: pathToFileURL(cwd).href, name: basename(cwd) }],
			requestTimeoutMs: server.timeout_ms,
		});

		live.client = client;

		try {
			await client.connect(
				(this.#options.create_transport ?? transport_of)(server),
			);
			const listed = await client.listTools();

			live.tools = listed.map((tool) => {
				const name = createMcpToolName(server.name, tool.name, (n) =>
					this.#taken.has(n),
				);

				this.#taken.add(name);

				return mcp_tool(client, tool, name, server.name);
			});
			live.status.state = 'connected';
			live.status.tools = live.tools.length;
			client.onClose(() => {
				live.tools = [];
				live.status.tools = 0;
				live.status.state = 'failed';
				live.status.error = 'the connection closed';
			});
		} catch (error) {
			live.status.state = 'failed';
			live.status.error =
				error instanceof Error ? error.message : String(error);
			await client.close().catch(() => undefined);
		}
	}

	// Entries and files that were skipped, from the last start.
	get problems(): readonly string[] {
		return this.#problems;
	}

	status(): ServerStatus[] {
		return [...this.#servers.values()].map((live) => ({
			...live.status,
		}));
	}

	// The tools of the servers that are connected now, and the resource
	// tools when one of them offers resources.
	tools(): ExtraTool[] {
		const live = [...this.#servers.values()].filter(
			(entry) => entry.status.state === 'connected',
		);

		return [
			...live.flatMap((entry) => entry.tools),
			...resource_tools(
				live.flatMap((entry) =>
					entry.client
						? [{ name: entry.status.name, client: entry.client }]
						: [],
				),
			),
		];
	}

	async stop() {
		const clients = [...this.#servers.values()].flatMap((live) =>
			live.client ? [live.client] : [],
		);

		await Promise.all(
			clients.map((client) => client.close().catch(() => undefined)),
		);
	}
}
