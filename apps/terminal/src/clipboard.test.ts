import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { offline_extensions } from './extensions/index.ts';
import { render_app } from './test/app.ts';
import { host_clipboard } from './test/env.ts';

test('the extension clipboard API copies text and returns its result', async () => {
	host_clipboard.writeText.mockClear();
	host_clipboard.writeText.mockResolvedValue({ status: 'written' });

	const extensions = offline_extensions();
	await render_app(
		new Conversation({ model: { async reply() {} } }),
		{
			exit_on_ctrl_c: false,
			extensions,
		},
	);

	const context = extensions.user.context(undefined, 'test');
	const copy_text = (text: string) => context.ui.copy_text?.(text);

	expect(await copy_text('selected result')).toBe(true);
	expect(host_clipboard.writeText.mock.calls[0]?.[0]).toBe(
		'selected result',
	);
	expect(await copy_text('   ')).toBe(false);
});

test('the extension clipboard API does not access the host after cancellation', async () => {
	host_clipboard.writeText.mockClear();

	const extensions = offline_extensions();
	await render_app(
		new Conversation({ model: { async reply() {} } }),
		{
			exit_on_ctrl_c: false,
			extensions,
		},
	);

	const turn = new AbortController();
	const context = extensions.user.context(turn.signal, 'test');
	const copy_text = (text: string) => context.ui.copy_text?.(text);

	turn.abort();
	expect(() => copy_text('selected result')).toThrow();
	expect(host_clipboard.writeText).not.toHaveBeenCalled();
});
