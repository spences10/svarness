import type { ChatModel, ReplyInput } from '@svarness/domain';

// A turn stays open until the test ends it or the conversation aborts it.
export function held(initial?: string) {
	const turns: { input: ReplyInput; end: (text?: string) => void }[] =
		[];

	const model: ChatModel = {
		reply(input) {
			const done = Promise.withResolvers<void>();

			const send = (delta: string) =>
				input.on_event({ type: 'text', delta });

			input.signal.addEventListener('abort', () =>
				done.reject(new Error('aborted')),
			);

			if (initial !== undefined) send(initial);
			turns.push({
				input,
				end(text) {
					if (text !== undefined) send(text);
					done.resolve();
				},
			});

			return done.promise;
		},
	};

	return { model, turns };
}
