import type { ChatModel, TurnOutcome } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { Conversation } from './index.ts';
import { memory_writer } from './test/memory-writer.ts';

// A model that edits a.ts to the prompt's text and records what the
// conversation tells it about each turn's outcome.
function worked() {
	const { files, writer } = memory_writer({ 'a.ts': 'zero' });
	const outcomes: [number, TurnOutcome][] = [];

	const model: ChatModel = {
		async reply({ messages, on_change }) {
			const text = messages.at(-1)!.text;

			if (text !== 'talk')
				await on_change!({
					path: 'a.ts',
					old_text: files['a.ts'],
					new_text: text,
				});
		},
		outcome: (ordinal, outcome) => outcomes.push([ordinal, outcome]),
	};

	return { chat: new Conversation({ model, writer }), outcomes };
}

test('undo reports the turn it reverted, and nothing when nothing was reverted', async () => {
	const { chat, outcomes } = worked();
	await chat.send('one');
	await chat.send('talk');
	await chat.undo();

	expect(outcomes).toEqual([
		[
			0,
			{
				type: 'revert',
				kind: 'undo',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
	]);

	await chat.undo();
	expect(outcomes).toHaveLength(1);
});

test('rewind reports every dropped turn, with whether files were reverted', async () => {
	const { chat, outcomes } = worked();
	await chat.send('one');
	await chat.send('two');
	await chat.send('talk');
	await chat.rewind(1, { files: true });

	expect(outcomes.map(([ordinal, o]) => [ordinal, o])).toEqual([
		[
			1,
			{
				type: 'revert',
				kind: 'rewind',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
		[
			2,
			{
				type: 'revert',
				kind: 'rewind',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
	]);

	outcomes.length = 0;
	await chat.rewind(0, { files: false });

	expect(outcomes).toEqual([
		[
			0,
			{
				type: 'revert',
				kind: 'rewind',
				files: false,
				reverted: 0,
				stale: 0,
				failed: 0,
			},
		],
	]);
});
