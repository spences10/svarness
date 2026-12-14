import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import type { ComposerInput } from './controller.svelte.ts';
import { RecipientDrafts } from './recipient-drafts.svelte.ts';

test('a late paste, caret, attachments and queue position stay with the original recipient', () => {
	const agent = new Conversation({
		model: { reply: async () => {} },
	});

	const input: ComposerInput = {
		plainText: 'x!',
		cursorOffset: 1,
		isDestroyed: false,
		editBuffer: { stringIndexToCellOffset: (i) => i },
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

	try {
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
	} finally {
		agent.dispose();
	}
});
