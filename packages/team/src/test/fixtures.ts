import type {
	ChatModel,
	ReplyInput,
	WorkspaceWriter,
} from '@svarness/core';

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

export function writer_of(): WorkspaceWriter {
	const files = new Map<string, string>();

	return {
		async resolve(path) {
			return { path };
		},
		async snapshot(path) {
			return files.get(path) ?? null;
		},
		async write(path, before, after) {
			if ((files.get(path) ?? null) !== before) return 'stale';
			files.set(path, after);

			return 'applied';
		},
		async remove(path, expected) {
			if (files.get(path) !== expected) return 'stale';
			files.delete(path);

			return 'applied';
		},
	};
}
