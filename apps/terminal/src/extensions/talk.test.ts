import { log_redactor } from '@svarness/app/observe';
import { Settings } from '@svarness/app/settings/settings.svelte';
import type {
	ExtensionApi,
	ExtensionComposer,
} from '@svarness/domain/extension-api';
import * as model from '@svarness/model';
import {
	existsSync,
	readFileSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
	afterEach,
	describe,
	expect,
	onTestFinished,
	test,
	vi,
} from 'vite-plus/test';
import {
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import { settings_store } from '../test/settings.ts';
import { extensions, start_extensions } from './index.ts';

const talk_bundles = extensions.filter(
	(entry) => entry.id === 'talk',
);

function fake_microphone(cwd: string) {
	vi.stubEnv('PATH', cwd);
	const marker = join(cwd, 'recording');
	writeFileSync(
		join(cwd, 'pw-record'),
		`#!${process.execPath}
const fs = require('node:fs');
const marker = ${JSON.stringify(marker)};
const pcm = Buffer.alloc(640);
for (let i = 0; i < 320; i++) pcm.writeInt16LE(i % 2 ? 30000 : -30000, i * 2);
process.on('SIGINT', () => { fs.rmSync(marker, {force:true}); process.exit(0); });
fs.writeFileSync(marker, 'recording');
setInterval(() => process.stdout.write(pcm), 10);
`,
		{ mode: 0o755 },
	);

	const upload = vi.fn(async () =>
		Response.json({ text: 'hello there' }),
	);

	vi.stubGlobal('fetch', upload);

	return { recording: () => existsSync(marker), upload };
}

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

describe.runIf(talk_bundles.length > 0)('Talk package', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	test('the bundled command reads and forgets the existing key beside auth.json', async () => {
		const workspace = extension_workspace();
		const path = join(workspace.cwd, 'talk.json');
		const key = 'synthetic-talk-key';
		writeFileSync(
			path,
			JSON.stringify({
				enabled: true,
				provider: 'deepgram',
				providers: { deepgram: { key, model: 'existing' } },
			}),
		);
		const mask = log_redactor(model, workspace);
		const store = settings_store();
		const settings = new Settings(store);

		const slot = start_extensions(
			{ ...workspace, extensions: settings.extensions },
			talk_bundles,
		).user;

		onTestFinished(() => slot.found.dispose());
		await slot.ready;
		const status = await slot.run('talk', 'status');
		expect(status).toMatchObject({
			text: expect.stringContaining('existing) · key: stored'),
		});
		expect(JSON.stringify(status)).not.toContain(key);
		expect(mask(key)).not.toContain(key);
		settings.extensions.toggle('talk');

		const disabled = start_extensions(
			{ ...workspace, extensions: new Settings(store).extensions },
			talk_bundles,
		).user;

		onTestFinished(() => disabled.found.dispose());
		await disabled.ready;
		expect(disabled.found.loaded).toEqual([]);
		expect(disabled.found.command('talk')).toBeUndefined();
		expect(mask(key)).not.toContain(key);
		await slot.run('talk', 'forget');
		expect(readFileSync(path, 'utf8')).not.toContain(key);
		expect(mask(key)).toBe(key);
	});

	async function run(
		command: '/talk' | '/talk setup' | 'hold',
		width = 84,
		kitty = true,
	) {
		const workspace = extension_workspace();
		const watch = observer();
		const mic = fake_microphone(workspace.cwd);
		vi.stubEnv('DEEPGRAM_API_KEY', undefined);
		vi.stubEnv('OPENAI_API_KEY', undefined);
		const path = join(workspace.cwd, 'talk.json');
		const provider = 'openai-compatible';

		if (command !== '/talk setup')
			writeFileSync(
				path,
				JSON.stringify({
					enabled: true,
					provider,
					providers: {
						[provider]: { endpoint: 'http://127.0.0.1:1' },
					},
				}),
			);
		const extensions = start_extensions(workspace, talk_bundles);
		await extensions.user.ready;
		expect(extensions.user.found.failed).toEqual([]);

		const session = new AbortController();
		extensions.user.session_signal = () => session.signal;
		await extensions.user.found.register(watch.register, 'observer');

		const { keys, frame, dispose } = await render_extension(
			extensions,
			width,
			kitty,
		);

		if (command !== 'hold') {
			await keys.typeText(command);
			keys.pressEnter();
			await frame(
				command === '/talk'
					? 'Listening'
					: 'choose a speech provider',
			);

			if (command === '/talk') await frame('│ █');
		}

		return {
			workspace,
			path,
			...mic,
			slot: extensions.user,
			session,
			to_key: async () => {
				for (const prompt of [
					'Endpoint ·',
					'Model',
					'paste or type',
				]) {
					keys.pressEnter();
					await frame(prompt);
				}
			},
			keys,
			frame,
			watch,
			dispose,
		};
	}

	test('the cursor becomes a volume bar while dictating, and words land in the draft', async () => {
		const { keys, frame, upload } = await run('/talk');
		keys.pressKey(' ');

		const done = await frame('hello there');
		expect(upload).toHaveBeenCalledOnce();
		expect(done).not.toContain('Listening');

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
				await frame('🦉猫█');
				keys.pressKey('\x1b[32;5:3u');
			} else {
				keys.pressKey(' ');
				keys.pressKey(' ');
			}

			await frame('🦉猫 hello there x');
			expect(watch.seen).not.toContain('release:space');
		},
	);

	test('Esc cancels; disposal stops recording and revokes the draft', async () => {
		const { keys, watch, frame, recording, dispose, upload, slot } =
			await run('/talk');

		keys.pressEscape();
		keys.pressKey('x');
		expect(await frame('│ x')).not.toContain('Listening');
		await vi.waitFor(() => expect(recording()).toBe(false));
		keys.pressBackspace();
		await keys.typeText('/talk');
		keys.pressEnter();
		await frame('Listening');
		await vi.waitFor(() => expect(recording()).toBe(true));
		const draft = watch.draft()!;
		await dispose();
		expect(upload).not.toHaveBeenCalled();
		expect(slot.found.command('talk')).toBeUndefined();

		const context = vi.fn(() =>
			slot.context(undefined, 'after-reload'),
		);

		expect(
			slot.found.key(
				{
					name: 'space',
					kind: 'press',
					ctrl: false,
					shift: false,
					meta: false,
				},
				context,
			),
		).toBe(false);
		expect(context).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(recording()).toBe(false));
		draft.set('late');
		draft.insert('text');
		expect(draft.text()).toBe('');
	});

	test('reload during capture drops the old audio and leaves one working command', async () => {
		const { workspace, recording, upload, dispose } =
			await run('/talk');

		await dispose();
		await vi.waitFor(() => expect(recording()).toBe(false));
		expect(upload).not.toHaveBeenCalled();

		const next = start_extensions(workspace, talk_bundles);
		await next.user.ready;
		expect(next.user.found.failed).toEqual([]);
		const { keys, frame } = await render_extension(next, 84);
		await keys.typeText('/talk');
		keys.pressEnter();
		await frame('│ █');
		keys.pressEnter();
		await frame('hello there');
		expect(upload).toHaveBeenCalledOnce();
	});

	test('leaving the composer or the session stops the microphone', async () => {
		const { keys, frame, recording, session } = await run('/talk');
		keys.pressKey('F2');
		await frame('Settings');
		await vi.waitFor(() => expect(recording()).toBe(false));
		keys.pressEscape();
		await frame('Ask a question');
		await keys.typeText('/talk');
		keys.pressEnter();
		await frame('Listening');
		await vi.waitFor(() => expect(recording()).toBe(true));
		session.abort();
		await vi.waitFor(() => expect(recording()).toBe(false));
	});

	test('/talk setup retries a required key, and cancellation saves nothing', async () => {
		const { keys, frame, to_key, path } = await run('/talk setup');
		await to_key();
		keys.pressEnter();
		await frame('Deepgram needs a key.');
		keys.pressEscape();
		await frame('Talk setup cancelled.');
		expect(readFileSync(path, 'utf8')).toBe('{}');
	});

	for (const width of [44, 110])
		test(`/talk setup masks a typed and pasted key (${width} wide)`, async () => {
			const { path, keys, frame, watch, to_key } = await run(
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
			expect(masked).toContain('Audio goes to api.deepgram.com');
			expect(masked).toContain('The key is stored in');
			expect(masked).toContain('Enter next · Esc cancel');
			expect(masked).not.toContain('token');
			expect(masked).not.toContain('pasted');
			keys.pressEnter();

			expect(await frame('Talk is on')).not.toContain(
				'tokenpastedkey',
			);
			keys.pressKey('\x1b[116;1:3u');
			keys.pressKey('b');
			await frame('│ b');
			expect(watch.seen).toEqual(['press:b']);
			expect(statSync(path).mode & 0o777).toBe(0o600);
			expect(
				JSON.parse(readFileSync(path, 'utf8')).providers.deepgram,
			).toMatchObject({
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
});
