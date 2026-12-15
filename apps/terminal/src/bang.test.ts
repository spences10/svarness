import { open_test_session } from '@svarness/app/test/session';
import { create_command_runner } from '@svarness/local';
import { until } from '@svarness/test-support';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

async function shell_ui(width: number, hold?: Promise<void>) {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'svarness-bang-'));
	onTestFinished(() => dir.remove());
	const sent: string[] = [];

	const { chat, session, close } = open_test_session(
		{
			async reply({ messages, on_event }) {
				sent.push(messages.map((m) => m.text).join('\n'));

				if (hold && sent.length === 1) await hold;
				on_event({ type: 'text', delta: 'Model response' });
			},
		},
		undefined,
		create_command_runner({ cwd: dir.path }),
	);

	onTestFinished(close);
	const { services } = session;

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 30,
			kittyKeyboard: true,
			props: { conversation: chat, mode: 'Fixture', services },
		}),
	);

	onTestFinished(() => ui.dispose());
	const keys = ui.mockInput;

	async function submit(text: string) {
		await keys.typeText(text);
		keys.pressEnter();
	}

	return { ui, keys, submit, sent, chat, services };
}

for (const width of [48, 120])
	test(`! shares output, !! stays local and Ctrl+O folds its card at ${width} columns`, async () => {
		const { ui, keys, submit, sent, chat, services } =
			await shell_ui(width);

		await submit('! echo $((20+22)) > result; cat result');
		await ui.waitForFrame(
			(frame) => frame.includes('42') && frame.includes('exit 0'),
		);
		await submit('!!cat result; echo $((90+9))');
		await ui.waitForFrame((frame) => frame.includes('99'));
		keys.pressKey('o', { ctrl: true });
		await ui.waitForFrame(
			(frame) => !frame.includes('99') && frame.includes('42'),
		);
		expect(sent).toEqual([]);
		const id = services.current_session();
		services.new_session();
		expect(chat.display_messages).toHaveLength(0);
		services.resume_session(id);
		expect(chat.display_messages).toHaveLength(1);
		await submit('explain');
		await ui.waitForFrame((frame) =>
			frame.includes('Model response'),
		);
		expect(sent[0]).toContain('42');
		expect(sent[0]).not.toContain('99');
		expect(sent[0]).not.toContain('!!');
	});

for (const width of [48, 120])
	test(`shell hints switch before Enter and clear with the prefix at ${width} columns`, async () => {
		const { ui, keys, sent } = await shell_ui(width);
		await keys.typeText('!');

		const shared = await ui.waitForFrame((frame) =>
			frame.includes('! Shell · shares output with model'),
		);

		expect(shared).toContain('Enter run · !! local only');
		await keys.typeText('!');

		const local = await ui.waitForFrame((frame) =>
			frame.includes('!! Shell · local only'),
		);

		expect(local).toContain('Enter run · ! share with model');
		keys.pressBackspace();
		await ui.waitForFrame((frame) =>
			frame.includes('shares output with model'),
		);
		keys.pressBackspace();
		await ui.waitForFrame(
			(frame) =>
				!frame.includes('Shell ·') &&
				frame.includes('Ask a question'),
		);
		expect(sent).toEqual([]);
	});

test('both prefixes run during a reply; Esc stops only the command', async () => {
	const hold = Promise.withResolvers<void>();
	onTestFinished(() => hold.resolve());

	const { ui, keys, submit, sent, chat } = await shell_ui(
		100,
		hold.promise,
	);

	await submit('first');
	await until(() => chat.phase === 'replying');
	await submit('!! printf $((120+3)); sleep 30');
	await ui.waitForFrame(
		(s) => s.includes('123') && s.includes('Esc stop command'),
	);
	await submit('! echo $((20+22)); exit 7');
	await ui.waitForFrame(
		(s) => s.includes('42') && s.includes('exit 7'),
	);
	expect(chat.queue.items).toEqual([]);
	keys.pressEscape();
	await ui.waitForFrame((s) => s.includes('Stopped'));
	expect(chat.phase).toBe('replying');
	await submit('why?');
	await until(() => chat.queue.items.length === 1);
	hold.resolve();
	await until(() => sent.length === 2);
	expect(sent[0]).toBe('first');
	expect(sent[1]).toContain('Model response');
	expect(sent[1]).toContain('exit code 7');
	expect(sent[1]).toContain('42');
	expect(sent[1]).not.toContain('sleep');
});
