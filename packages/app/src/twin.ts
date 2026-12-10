import type { Conversation } from '@svarness/core';
import type { AppServices } from './services.ts';

// A started browser twin.
export type TwinServer = { url: string; stop(): void };

// Starts the browser twin for a conversation. The app that has the page
// makes it (apps/terminal/src/twin.ts); this package never imports the page.
export type TwinLauncher = (
	chat: Conversation,
	services: AppServices,
) => Promise<TwinServer>;

// The browser twin: started on first use, stopped with the session.
export function create_twin(
	chat: Conversation,
	services: AppServices,
	// Absent: /web is unavailable.
	launch?: TwinLauncher,
) {
	let twin: Promise<TwinServer> | undefined;
	let running: string | undefined;

	return {
		async open(): Promise<string> {
			if (!launch)
				throw new Error('The browser twin is unavailable.');
			twin ??= launch(chat, services);

			try {
				running = (await twin).url;

				return running;
			} catch (error) {
				twin = undefined;
				throw error;
			}
		},
		// The URL once the twin has started; undefined before and after.
		url: () => running,
		// A start still in flight stops as soon as it lands.
		stop() {
			void twin?.then(
				(server) => server.stop(),
				() => {},
			);
			twin = undefined;
			running = undefined;
		},
	};
}
