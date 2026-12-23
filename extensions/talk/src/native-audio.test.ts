import type { ExtensionToggle } from 'svarness';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { TalkInput } from './dictation.ts';
import { talk_report, talk_settings } from './settings.ts';
import { talk_setup } from './setup.ts';
import { Talk, type TalkContext } from './talk.ts';
import { memory_secrets } from './test/fakes.ts';

function fixture() {
	let saved = '{}';
	let draft = 'unfinished';
	const controller = new AbortController();
	const stop = vi.fn();
	const send = vi.fn(async (_wav: Uint8Array) => {});
	const notify = vi.fn();
	const panel = vi.fn(async () => 'native-audio');
	const file = {
		path: '/config/talk.json',
		read: () => saved,
		write: (text: string) => {
			saved = text;
		},
		update: (change: (text: string) => string) => {
			saved = change(saved);
		},
	};
	const secrets = memory_secrets();
	const talk = new Talk({
		file,
		secrets,
		env: {},
		recorder(on) {
			on.data(new Uint8Array([1, 2]));
			on.data(new Uint8Array([3, 4]));
			return { stop };
		},
	});
	const ctx = {
		audio: { send },
		signal: controller.signal,
		ui: { panel, notify },
		session: {
			model: () => ({
				provider: 'openai-codex',
				model: 'gpt-6.3-astra',
			}),
		},
		composer: {
			text: () => draft,
			caret: () => draft.length,
			set: (text: string) => {
				draft = text;
			},
			insert: (text: string) => {
				draft += text;
			},
			meter: () => undefined,
		},
		set_status: vi.fn<(text: string) => void>(),
	} satisfies TalkContext;
	const input = new TalkInput(talk, (error) => (error as Error).message);
	const key = (
		kind: 'press' | 'repeat' | 'release',
		name = 'space',
	) =>
		input.key(
			{ kind, name, ctrl: false, shift: false, meta: false },
			ctx,
		);

	return {
		talk,
		secrets,
		input,
		ctx,
		file,
		panel,
		key,
		send,
		stop,
		controller,
		notify,
	};
}

test('setup, status and F2 share the saved provider without replacing dictation settings', async () => {
	const { talk, ctx, file, panel, secrets } = fixture();
	let rows: readonly ExtensionToggle[] = [];
	onTestFinished(
		talk_settings(talk).subscribe((next) => {
			rows = next;
		}),
	);
	await talk.setup({
		provider: 'deepgram',
		key: 'stored-secret',
		model: 'custom',
	});
	const status = await talk_setup(talk, ctx);
	expect(panel).toHaveBeenCalledTimes(1);
	expect(status).toMatchObject({
		summary: expect.any(String),
		sections: [
			{
				rows: [
					{ value: 'ready' },
					{ value: 'openai-codex/gpt-6.3-astra' },
				],
			},
			{ text: expect.stringContaining('release sends') },
		],
	});
	expect(new Talk({ file, secrets }).status().mode).toBe('native');
	expect(
		rows.filter((row) => row.value === 'On').map((row) => row.key),
	).toEqual(['native-audio']);
	expect(JSON.stringify(rows)).not.toContain('stored-secret');
	await rows.find((row) => row.key === 'deepgram')!.toggle();
	expect(talk.status()).toMatchObject({
		mode: 'dictation',
		model: 'custom',
		key_source: 'stored',
	});
	await rows.find((row) => row.key === 'deepgram')!.toggle();
	expect(talk.status().enabled).toBe(false);
});

test('holding Space sends one WAV on release without sending or replacing the draft', async () => {
	const { talk, ctx, key, send, stop } = fixture();
	await talk.setup({ provider: 'native-audio' });
	const now = vi.spyOn(Date, 'now').mockReturnValue(0);
	onTestFinished(() => {
		now.mockRestore();
	});
	expect(key('press')).toBe(false);
	ctx.composer.set('unfinished ');
	now.mockReturnValue(400);
	expect(key('repeat')).toBe(true);
	expect(send).not.toHaveBeenCalled();
	expect(key('release')).toBe(true);
	expect(stop).toHaveBeenCalledTimes(1);
	expect(ctx.composer.text()).toBe('unfinished');
	expect(send).toHaveBeenCalledExactlyOnceWith(
		expect.any(Uint8Array),
	);
	const wav = Buffer.from(send.mock.calls[0][0]);
	expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
	expect(wav.readUInt32LE(24)).toBe(16_000);
	expect([...wav.subarray(44)]).toEqual([1, 2, 3, 4]);
});

test('Escape and session cancellation discard native recordings', async () => {
	const { talk, input, ctx, key, send, stop, controller } = fixture();
	await talk.setup({ provider: 'native-audio' });
	input.toggle(ctx);
	key('press', 'escape');
	input.toggle(ctx);
	controller.abort();
	key('release');
	expect(stop).toHaveBeenCalledTimes(2);
	expect(send).not.toHaveBeenCalled();
});

test('unavailable native audio never starts the recorder or falls back to transcription', async () => {
	const { talk, input, ctx, notify, stop } = fixture();
	const unavailable = { ...ctx, audio: undefined };
	const status = await talk.setup({ provider: 'native-audio' });
	expect(
		talk_report(status, unavailable).sections[0].rows?.[0].value,
	).toBe('unavailable');
	input.toggle(unavailable);
	input.cancel();
	expect(stop).not.toHaveBeenCalled();
	expect(notify).toHaveBeenCalledWith(
		expect.stringContaining('idle main chat'),
	);
});

test('a rejected voice note reports the host error and leaves the composer free', async () => {
	const { talk, input, ctx, send, notify, key } = fixture();
	await talk.setup({ provider: 'native-audio' });
	send.mockRejectedValueOnce(new Error('The conversation changed.'));
	input.toggle(ctx);
	expect(ctx.set_status).toHaveBeenLastCalledWith(
		'Recording: stop to send │ Esc cancels',
	);
	key('press', 'return');
	expect(ctx.set_status).toHaveBeenLastCalledWith('');
	await vi.waitFor(() =>
		expect(notify).toHaveBeenCalledWith(
			'Talk: The conversation changed.',
		),
	);
});

test('Escape while transcribing cancels the upload and leaves Talk ready to record', async () => {
	const { talk, input, ctx, key, notify } = fixture();
	await talk.setup({ provider: 'openai-compatible', key: 'k1' });
	const upload = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(
			(_url, init) =>
				new Promise((_, reject) => {
					init?.signal?.addEventListener('abort', () =>
						reject(init.signal?.reason),
					);
				}),
		);
	onTestFinished(() => {
		upload.mockRestore();
	});
	input.toggle(ctx);
	key('press', 'return');
	expect(ctx.set_status).toHaveBeenLastCalledWith(
		'Transcribing… │ Esc cancels',
	);
	expect(key('press', 'escape')).toBe(true);
	expect(upload.mock.calls[0][1]?.signal?.aborted).toBe(true);
	expect(ctx.set_status).toHaveBeenLastCalledWith('');
	input.toggle(ctx);
	// The cancelled upload settles after the next recording starts.
	await new Promise((resolve) => setTimeout(resolve));
	expect(ctx.set_status).toHaveBeenLastCalledWith(
		'Listening │ Esc cancels',
	);
	expect(ctx.composer.text()).toBe('unfinished');
	expect(notify).not.toHaveBeenCalled();
	expect(key('press', 'escape')).toBe(true);
	expect(key('press', 'escape')).toBe(false);
});
