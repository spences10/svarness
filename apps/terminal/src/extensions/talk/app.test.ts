import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionComposer,
} from '@svarness/domain/extension-api';
import {
	Talk,
	talk_keys,
	type Recorder,
	type SpeechProvider,
} from '@svarness/talk';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from '../../app.svelte';
import { frame_with } from '../../test/frames.ts';
import {
	start_extensions,
	talk as talk_extension,
	user_slot,
} from '../index.ts';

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

function observer() {
	const seen: string[] = [];
	let draft: ExtensionComposer | undefined;

	function register(api: ExtensionApi) {
		api.on('key', (event, ctx) => {
			draft = ctx.composer;
			seen.push(`${event.kind}:${event.name}`);
		});
	}

	return { register, seen, draft: () => draft };
}

function workspace() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-talk-app-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));

	return dir;
}

test('the bundled command reads and forgets the existing key beside auth.json', async () => {
	const cwd = workspace();
	const config_dir = join(cwd, 'config');
	const auth_path = join(config_dir, 'auth.json');
	const talk = new Talk({ config_dir });
	talk.setup({ provider: 'deepgram', key: 'stored-token' });

	const slot = user_slot(
		start_extensions({ cwd, auth_path }, [talk_extension]),
	);

	onTestFinished(() => slot.found.dispose());
	const status = await slot.run('talk', 'status');
	expect(status).toMatchObject({
		text: expect.stringContaining('key: stored'),
	});
	expect(JSON.stringify(status)).not.toContain('stored-token');
	await slot.run('talk', 'forget');
	expect(talk_keys(auth_path)).toEqual([]);
});

async function run(
	command: '/talk' | '/talk setup' | 'hold',
	width = 84,
	kitty = true,
) {
	const dir = workspace();
	const watch = observer();
	let recording = false;

	const talk = new Talk({
		config_dir: dir,
		providers: [
			echo,
			{ ...echo, id: 'private', name: 'Private', key: 'required' },
		],
		recorder(on) {
			const mic = loud(on);
			recording = true;

			return {
				stop() {
					recording = false;
					mic.stop();
				},
			};
		},
	});

	if (command !== '/talk setup') talk.setup({ provider: 'echo' });

	const extensions = start_extensions(
		{ cwd: dir, auth_path: join(dir, 'auth.json') },
		[talk_extension],
		{ talk },
	);

	const session = new AbortController();
	const slot = user_slot(extensions);
	slot.session_signal = () => session.signal;
	await slot.found.register(watch.register, 'observer');

	const ui = await testRender(App, {
		width,
		height: 24,
		kittyKeyboard: kitty,
		props: {
			conversation: new Conversation({ model: quiet }),
			mode: 'Offline fixture',
			extensions,
		},
	});

	let cleanup: Promise<void> | undefined;
	const dispose = () => (cleanup ??= ui.dispose());
	onTestFinished(dispose);

	const keys = ui.mockInput;
	const frame = (text: string) => frame_with(ui, text);

	if (command !== 'hold') {
		await keys.typeText(command);
		keys.pressEnter();
		await frame(
			command === '/talk' ? 'Listening' : 'choose a speech provider',
		);
	}

	return {
		talk,
		session,
		to_key: async () => {
			for (const prompt of ['Endpoint ·', 'Model', 'paste or type']) {
				keys.pressEnter();
				await frame(prompt);
			}
		},
		keys,
		frame,
		watch,
		dispose,
		recording: () => recording,
	};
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

test.each([true, false])(
	'hold Space dictates at the Unicode caret (kitty: %s)',
	async (kitty) => {
		const { keys, frame, watch } = await run(
			'hold',
			kitty ? 44 : 110,
			kitty,
		);

		await keys.pasteBracketedText('🦉猫x');
		await frame('🦉猫x');
		keys.pressArrow('left');
		keys.pressKey(' ');
		await sleep(320);

		if (kitty) {
			keys.pressKey('\x1b[32;1:2u');
			await frame('Listening');
			keys.pressKey('\x1b[32;5:3u'); // Ctrl now held at release.
		} else {
			keys.pressKey(' ');
			keys.pressKey(' ');
		}

		await frame('🦉猫 hello there x');
		expect(watch.seen).not.toContain('release:space');
	},
);

test('Esc cancels; disposal stops recording and revokes the draft', async () => {
	const { keys, watch, frame, recording, dispose } =
		await run('/talk');

	keys.pressEscape();
	keys.pressKey('x');
	expect(await frame('│ x')).not.toContain('Listening');
	expect(recording()).toBe(false);
	keys.pressBackspace();
	await keys.typeText('/talk');
	keys.pressEnter();
	await frame('Listening');
	expect(recording()).toBe(true);
	const draft = watch.draft()!;
	await dispose();
	expect(recording()).toBe(false);
	draft.set('late');
	draft.insert('text');
	expect(draft.text()).toBe('');
});

test('leaving the composer or the session stops the microphone', async () => {
	const { keys, frame, recording, session } = await run('/talk');
	keys.pressKey('F2');
	await frame('Settings');
	expect(recording()).toBe(false);
	keys.pressEscape();
	await frame('Ask a question');
	await keys.typeText('/talk');
	keys.pressEnter();
	await frame('Listening');
	session.abort();
	expect(recording()).toBe(false);
});

test('/talk setup retries a required key, and cancellation saves nothing', async () => {
	const { keys, frame, to_key, talk } = await run('/talk setup');
	keys.pressArrow('down');
	await to_key();
	keys.pressEnter();
	await frame('Private needs a key.');
	keys.pressEscape();
	await frame('Talk setup cancelled.');
	expect(talk.status().enabled).toBe(false);
});

for (const width of [44, 110])
	test(`/talk setup masks a typed and pasted key (${width} wide)`, async () => {
		const { talk, keys, frame, watch, to_key } = await run(
			'/talk setup',
			width,
		);

		watch.seen.length = 0;
		watch.draft()!.set('blocked');
		await to_key();

		await keys.typeText('tokenX');
		keys.pressBackspace();
		await keys.pasteBracketedText(' pasted\nkey ');

		const masked = await frame('••••••••••••');
		expect(masked).toContain('Audio goes to 127.0.0.1:1');
		expect(masked).toContain('The key is stored in');
		expect(masked).toContain('Enter next · Esc cancel');
		expect(masked).not.toContain('token');
		expect(masked).not.toContain('pasted');
		keys.pressEnter();

		expect(await frame('Talk is on')).not.toContain('tokenpastedkey');
		// A release from the panel after focus moves back is not a draft key.
		keys.pressKey('\x1b[116;1:3u');
		keys.pressKey('b');
		await frame('│ b');
		expect(watch.seen).toEqual(['press:b']);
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
