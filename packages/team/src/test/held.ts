import type { ChatModel } from '@svarness/core';

// Holds each reply open without streaming text until the test ends or aborts it.
export function held() {
	const turns: { end: () => void }[] = [];

	const model: ChatModel = {
		reply(input) {
			const done = Promise.withResolvers<void>();

			input.signal.addEventListener('abort', () =>
				done.reject(new Error('aborted')),
			);
			turns.push({ end: done.resolve });

			return done.promise;
		},
	};

	return { model, turns };
}
