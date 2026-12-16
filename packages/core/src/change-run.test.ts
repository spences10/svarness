import type { ChatMessage } from '@svarness/domain';
import { expect, test, vi } from 'vite-plus/test';
import { revert_change, run_change } from './change-run.ts';
import { memory_writer } from './test/memory-writer.ts';

const path = 'a.ts';
const before = 'one two three';
const signal = new AbortController().signal;

function setup() {
	const { writer, files } = memory_writer({ [path]: before });
	const reply: ChatMessage = { role: 'assistant', text: '' };
	const write = vi.spyOn(writer, 'write');

	return { writer, reply, files, write };
}

test('an out-of-order batch swaps original text with one write and one undo', async () => {
	const { writer, files, write, reply } = setup();

	const edits = [
		{ old_text: 'three', new_text: 'one' },
		{ old_text: 'one', new_text: 'three' },
	];

	const result = await run_change({
		writer,
		reply,
		request: { path, edits },
		signal,
	});

	expect(result).toBe('Updated a.ts.');
	expect(write).toHaveBeenCalledTimes(1);
	expect(files[path]).toBe('three two one');
	expect(reply.changes).toHaveLength(1);
	await revert_change(writer, reply.changes![0], signal);
	expect(files[path]).toBe(before);
});

test.each([
	['one two', 'overlap'],
	['missing', 'not found'],
	['o', 'matches 2 places'],
])(
	'rejecting a batch containing %s leaves no write or undo',
	async (old_text, error) => {
		const { writer, reply, write } = setup();

		const edits = [
			{ old_text: 'two', new_text: '2' },
			{ old_text, new_text: '' },
		];

		const result = await run_change({
			writer,
			reply,
			request: { path, edits },
			signal,
		});

		expect(result).toContain(error);
		expect(write).not.toHaveBeenCalled();
		expect(reply.changes).toBeUndefined();
	},
);
