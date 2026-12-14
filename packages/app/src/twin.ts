import type { Conversation } from '@svarness/core';
import type { AppServices } from './services.ts';

export type TwinServer = { url: string; stop(): void };

export type TwinLauncher = (
	chat: Conversation,
	services: AppServices,
) => Promise<TwinServer>;

export function create_twin(
	chat: Conversation,
	services: AppServices,
	launch?: TwinLauncher,
) {
	return local_server(async () => {
		if (!launch) throw new Error('The browser twin is unavailable.');

		return launch(chat, services);
	});
}

// Each local app owns its own listener. Concurrent opens share one start;
// shutdown also closes a listener whose start is still in flight.
export function local_server(launch: () => Promise<TwinServer>) {
	let pending: Promise<TwinServer> | undefined;
	let running: string | undefined;

	return {
		async open(): Promise<string> {
			const start = (pending ??= launch());

			try {
				const { url } = await start;

				if (pending !== start) throw new Error('Session closed.');
				running = url;

				return url;
			} catch (error) {
				if (pending === start) pending = undefined;
				throw error;
			}
		},
		url: () => running,
		stop() {
			void pending?.then(
				(server) => server.stop(),
				() => {},
			);
			pending = undefined;
			running = undefined;
		},
	};
}
