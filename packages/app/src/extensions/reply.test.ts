import type { FileChange } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { extension_reply } from './reply.ts';

test('reply actions see the recorded edits, masked and independent of later changes', () => {
	const edit: FileChange = {
		path: 'secret.ts',
		before: 'old secret',
		after: 'new secret',
		status: 'applied',
	};

	const reply = extension_reply(
		{
			role: 'assistant',
			text: 'Updated secret',
			changes: [
				edit,
				{ ...edit, before: null, after: '', omitted: true },
			],
		},
		(text) => text.replaceAll('secret', '[masked]'),
	);

	edit.status = 'reverted';
	edit.after = 'later';
	expect(reply?.text).not.toContain('secret');
	expect(reply?.changes?.[0]).toEqual({
		path: '[masked].ts',
		before: 'old [masked]',
		after: 'new [masked]',
		status: 'applied',
	});
	expect(reply?.changes?.[1]).toMatchObject({
		before: null,
		omitted: true,
	});
});
