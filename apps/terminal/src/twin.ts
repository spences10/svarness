import type { Conversation } from '@svarness/core';
import type { WebOptions } from '@svarness/web';
import type { AppServices } from './services.ts';
import { version } from './version.ts';

// The browser twin: started on first use, stopped with the session.
export function create_twin(
	chat: Conversation,
	services: AppServices,
	// What the twin follows. Absent: /web is unavailable.
	web?: Pick<WebOptions, 'settings' | 'themes' | 'extensions'>,
) {
	let twin: Promise<{ url: string; stop(): void }> | undefined;
	let running: string | undefined;

	return {
		async open(): Promise<string> {
			if (!web) throw new Error('The browser twin is unavailable.');
			twin ??= import('@svarness/web').then(({ start_web }) =>
				start_web({
					conversation: chat,
					// The twin's splash shows the version too.
					services: { ...services, version: () => version },
					...web,
				}),
			);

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
