import { Conversation, type ChatModel } from '@svarness/core';
import {
	Talk,
	type Recorder,
	type SpeechProvider,
} from '@svarness/talk';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { talk as talk_extension } from './index.ts';

const quiet: ChatModel = { async reply() {} };
let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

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

test('the cursor becomes a volume bar while dictating, and words land in the draft', async () => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-talk-app-'));

	const talk = new Talk({
		auth_path: join(dir, 'auth.json'),
		providers: [echo],
		recorder: loud,
	});

	talk.setup({ provider: 'echo' });

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 84,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: new Conversation({ model: quiet }),
				mode: 'Offline fixture',
				extensions: [{ extension: talk_extension, state: talk }],
			},
		}),
	);

	await ui.mockInput.typeText('/talk');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) => f.includes('Listening'));
	// The loud recording raises the bar to full height at the caret.
	await ui.waitForFrame((f) => f.includes('│ █'));

	ui.mockInput.pressKey(' ');

	const done = await ui.waitForFrame((f) =>
		f.includes('hello there'),
	);

	expect(done).not.toContain('Listening');

	// The bar is gone from the composer; the splash above draws with
	// block characters too, so only the draft's line is checked.
	const draft = done
		.split('\n')
		.find((line) => line.includes('hello there'));

	expect(draft).not.toMatch(/[▁▂▃▄▅▆▇█]/);
	ui.renderer.destroy();
});

async function open_setup(width: number) {
	dir = mkdtempSync(join(tmpdir(), 'svarness-talk-app-'));

	const talk = new Talk({
		auth_path: join(dir, 'auth.json'),
		providers: [echo],
		recorder: loud,
	});

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: new Conversation({ model: quiet }),
				mode: 'Offline fixture',
				extensions: [{ extension: talk_extension, state: talk }],
			},
		}),
	);

	await ui.mockInput.typeText('/talk setup');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) =>
		f.includes('choose a speech provider'),
	);

	return { talk, ui };
}

for (const width of [44, 110])
	test(`/talk setup masks a typed and pasted key (${width} wide)`, async () => {
		const { talk, ui } = await open_setup(width);
		const keys = ui.mockInput;

		try {
			keys.pressEnter();
			await ui.waitForFrame((f) => f.includes('Endpoint ·'));
			keys.pressEnter();
			await ui.waitForFrame((f) => f.includes('Model'));
			keys.pressEnter();
			await ui.waitForFrame((f) => f.includes('paste or type'));
			await keys.typeText('tokenX');
			keys.pressBackspace();
			await keys.pasteBracketedText(' pasted\nkey ');

			const masked = await ui.waitForFrame((f) =>
				f.includes('••••••••••••'),
			);

			expect(masked).not.toContain('token');
			expect(masked).not.toContain('pasted');
			keys.pressEnter();

			const done = await ui.waitForFrame((f) =>
				f.includes('Talk is on'),
			);

			expect(done).not.toContain('tokenpastedkey');
			expect(talk.providers()[0].chosen.key).toBe('tokenpastedkey');
		} finally {
			ui.renderer.destroy();
		}
	});

test('/talk setup opens the extension panel, and Esc closes it', async () => {
	const { ui } = await open_setup(84);
	ui.mockInput.pressEscape();

	const closed = await ui.waitForFrame((f) =>
		f.includes('Talk setup cancelled.'),
	);

	expect(closed).not.toContain('choose a speech provider');
	ui.renderer.destroy();
});
