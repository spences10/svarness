import { createSubscriber } from 'svelte/reactivity';
import type { McpSession, ServerStatus } from './session.ts';

export class McpServers {
	error = $state('');
	readonly #session: McpSession;
	readonly #subscribe = createSubscriber((update) =>
		this.#session.listen(update),
	);

	constructor(session: McpSession) {
		this.#session = session;
	}

	get list(): ServerStatus[] {
		this.#subscribe();

		return this.#session.status();
	}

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
