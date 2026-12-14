import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import {
	Talk,
	type Recorder,
	type SpeechProvider,
} from '@svarness/talk';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { frame_with } from '../../test/frames.ts';
import { talk as talk_extension } from './index.ts';

const quiet: ChatModel = { async reply() {} };

// A loud square wave, every 20 ms, until stopped.
const loud: Recorder = (on) => {
	const pcm = new Uint8Array(640);
	const view = new DataView(pcm.buffer);

	for (let i = 0; i < 320; i++)
		view.setInt16(i * 2, i % 2 ? 30_000 : -30_000, true);
	const timer = setInterval(() => on.data(pcm.slice()), 20);

	return { stop: () => clearInterval(timer) };
};

const echo: SpeechProvider = {
	id: 'echo',
	name: 'Echo',
	streams: true,
	key: 'optional',
	defaults: { endpoint: 'http://127.0.0.1:1', model: 'e' },
	env_keys: () => [],
	open: (_config, on) => ({
		send() {},
		async finish() {
			on.transcript({ text: 'hello there', final: true });
		},
		cancel() {},
	}),
};

async function run(command: '/talk' | '/talk setup', width = 84) {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-talk-app-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));

	const talk = new Talk({
		auth_path: join(dir, 'auth.json'),
		providers: [echo],
		recorder: loud,
	});

	if (command === '/talk') talk.setup({ provider: 'echo' });

	const ui = await testRender(App, {
		width,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation: new Conversation({ model: quiet }),
			mode: 'Offline fixture',
			extensions: [{ extension: talk_extension, state: talk }],
		},
	});

	onTestFinished(() => ui.dispose());

	const keys = ui.mockInput;
	const frame = (text: string) => frame_with(ui, text);
	await keys.typeText(command);
	keys.pressEnter();
	await frame(
		command === '/talk' ? 'Listening' : 'choose a speech provider',
	);

	return { talk, keys, frame };
}

test('the cursor becomes a volume bar while dictating, and words land in the draft', async () => {
	const { keys, frame } = await run('/talk');
	// The loud recording raises the bar to full height at the caret.
	await frame('│ █');
	keys.pressKey(' ');

	const done = await frame('hello there');
	expect(done).not.toContain('Listening');

	// The splash above draws with block characters too, so only check the draft.
	const draft = done
		.split('\n')
		.find((line) => line.includes('hello there'));

	expect(draft).not.toMatch(/[▁▂▃▄▅▆▇█]/);
});

for (const width of [44, 110])
	test(`/talk setup masks a typed and pasted key (${width} wide)`, async () => {
		const { talk, keys, frame } = await run('/talk setup', width);

		for (const prompt of ['Endpoint ·', 'Model', 'paste or type']) {
			keys.pressEnter();
			await frame(prompt);
		}

		await keys.typeText('tokenX');
		keys.pressBackspace();
		await keys.pasteBracketedText(' pasted\nkey ');

		const masked = await frame('••••••••••••');
		expect(masked).not.toContain('token');
		expect(masked).not.toContain('pasted');
		keys.pressEnter();

		expect(await frame('Talk is on')).not.toContain('tokenpastedkey');
		expect(talk.providers()[0].chosen).toEqual({
			...echo.defaults,
			key: 'tokenpastedkey',
		});
	});

test('/talk setup opens the extension panel, and Esc closes it', async () => {
	const { keys, frame } = await run('/talk setup');
	keys.pressEscape();
	expect(await frame('Talk setup cancelled.')).not.toContain(
		'choose a speech provider',
	);
});
