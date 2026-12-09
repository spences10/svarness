import type { McpSession, ServerStatus } from '@svarness/mcp';

// The MCP servers as the settings panel (F2) lists them, following the
// session as servers connect, fail or are turned on and off.
export class McpServers {
	// Counts the session's changes, so panels showing `list` follow them.
	#version = $state(0);
	// Why the last toggle failed; empty when it did not.
	error = $state('');
	readonly #session: McpSession;

	constructor(session: McpSession) {
		this.#session = session;
		session.listen(() => this.#version++);
	}

	get list(): ServerStatus[] {
		// oxlint-disable-next-line no-meaningless-void-operator -- reads the state so this getter reruns when it changes
		void this.#version;

		return this.#session.status();
	}

	// Turns a server on when it is off and off when it is on, and saves
	// that in its mcp.json.
	async toggle(name: string) {
		const server = this.list.find((s) => s.name === name);

		if (!server) return;

		try {
			await this.#session.set_enabled(
				name,
				server.state === 'disabled',
			);
			this.error = '';
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		}
	}
}

// The MCP extension's state in a live session.
export class McpSlot {
	readonly servers: McpServers;
	readonly session: McpSession;
	readonly open_url: (url: string) => Promise<boolean>;

	constructor(
		session: McpSession,
		open_url: (url: string) => Promise<boolean>,
	) {
		this.session = session;
		this.open_url = open_url;
		this.servers = new McpServers(session);
	}
}
