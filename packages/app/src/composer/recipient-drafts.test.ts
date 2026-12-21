import { Conversation } from '@svarness/core';
import { expect, onTestFinished, test } from 'vite-plus/test';
import type { ComposerInput } from './controller.svelte.ts';
import { RecipientDrafts } from './recipient-drafts.svelte.ts';

function fixture() {
	const agent = new Conversation({
		model: { reply: async () => {} },
	});

	const input: ComposerInput = {
		plainText: 'x!',
		cursorOffset: 1,
		isDestroyed: false,
		scrollY: 0,
		visualCursor: { visualRow: 0 },
		virtualLineCount: 1,
		editBuffer: {
			stringIndexToCellOffset: (i) => i,
			cellOffsetToStringIndex: (i) => i,
		},
		extmarks: {
			registerType: () => 1,
			create: () => 1,
			getAllForTypeId: () => [],
		},
		setText(text) {
			this.plainText = text;
		},
		replaceText(text) {
			this.plainText = text;
		},
		clear() {
			this.plainText = '';
		},
		focus() {},
	};

	const drafts = new RecipientDrafts({
		input: () => input,
		caret_index: () => input.cursorOffset,
		insert: (text) => {
			input.plainText += text;
			input.cursorOffset = input.plainText.length;
		},
	});

	onTestFinished(() => agent.dispose());

	return { drafts, input, agent };
}

test('a late paste, caret, attachments and queue position stay with the original recipient', () => {
	const { drafts, input, agent } = fixture();
	const main = drafts.current;
	main.back.set({ before: 7 });
	drafts.switch_to(agent);
	drafts.current.insert('agent only');
	main.insert('[Image #1]');
	main.attached.restore([
		{ name: 'one.png', bytes: 1, mime: 'image/png', data: 'AA==' },
	]);
	expect(input.plainText).toBe('agent only');
	expect(drafts.current.attached.list).toHaveLength(0);
	expect(drafts.current.back.pending).toBe(false);
	drafts.switch_to(undefined);
	expect(input.plainText).toBe('x[Image #1]!');
	expect(input.cursorOffset).toBe(input.plainText.length - 1);
	expect(
		drafts.current.attached.chips(input.plainText)[0]?.name,
	).toBe('one.png');
	expect(drafts.current.back.pending).toBe(true);
	expect(drafts.current.back.take()).toBe(7);
	expect(drafts.current.back.pending).toBe(false);
});

test('stash belongs to its recipient and swaps without losing the new draft', () => {
	const { drafts, input, agent } = fixture();
	const original = drafts.current;
	original.back.set({ before: 4 });
	original.attached.restore([
		{ name: 'one.png', bytes: 1, mime: 'image/png', data: 'AA==' },
	]);
	expect(drafts.stash()).toBe(true);
	expect(input.plainText).toBe('');
	expect(drafts.current.attached.list).toHaveLength(0);
	drafts.switch_to(agent);
	expect(drafts.stashed).toBe(false);
	expect(drafts.restore_stash()).toBe(false);
	drafts.switch_to();
	expect(drafts.stashed).toBe(true);
	drafts.current.insert('other');
	expect(drafts.restore_stash()).toBe(true);
	expect(drafts.current.attached.list).toHaveLength(1);
	expect(drafts.current.back.take()).toBe(4);
	expect(input.plainText).toBe('x!');
	expect(input.cursorOffset).toBe(1);
	drafts.current.clear();
	expect(drafts.restore_stash()).toBe(true);
	expect(input.plainText).toBe('other');
	expect(drafts.stashed).toBe(false);
});
