import { afterEach, expect, test } from 'vite-plus/test';
import * as v from 'valibot';
import type { Transcript } from '../provider.ts';
import { deepgram, listen_url } from './deepgram.ts';
import { openai_compatible } from './openai-compatible.ts';

let server: ReturnType<typeof Bun.serve> | undefined;

afterEach(() => {
	void server?.stop(true);
	server = undefined;
});

function collect() {
	const seen: Transcript[] = [];
	const errors: string[] = [];

	return {
		seen,
		errors,
		on: {
			transcript: (t: Transcript) => seen.push(t),
			error: (m: string) => errors.push(m),
		},
	};
}

test('openai-compatible uploads one WAV and reports one final result', async () => {
	let received = { auth: '', model: '', size: 0 };

	server = Bun.serve({
		port: 0,
		async fetch(req) {
			const form = await req.formData();
			const file = form.get('file');

			received = {
				auth: req.headers.get('authorization') ?? '',
				model: v.parse(v.string(), form.get('model')),
				size: file instanceof Blob ? file.size : -1,
			};

			return Response.json({ text: ' hello world ' });
		},
	});

	const c = collect();

	const session = openai_compatible.open(
		{
			endpoint: `http://127.0.0.1:${server.port}/v1/`,
			model: 'whisper-large-v3',
			key: 'sk-test',
		},
		c.on,
	);

	session.send(new Uint8Array(100));
	session.send(new Uint8Array(60));
	await session.finish();

	expect(received).toEqual({
		auth: 'Bearer sk-test',
		model: 'whisper-large-v3',
		size: 44 + 160,
	});
	expect(c.seen).toEqual([{ text: 'hello world', final: true }]);
	expect(c.errors).toEqual([]);
});

test('openai-compatible reports a refused upload without the key', async () => {
	server = Bun.serve({
		port: 0,
		fetch: () => new Response('no', { status: 401 }),
	});

	const c = collect();

	const session = openai_compatible.open(
		{
			endpoint: `http://127.0.0.1:${server.port}/v1`,
			model: 'm',
			key: 'sk-secret',
		},
		c.on,
	);

	session.send(new Uint8Array(10));
	await session.finish();
	expect(c.errors).toHaveLength(1);
	expect(c.errors[0]).toContain('401');
	expect(c.errors[0]).not.toContain('sk-secret');
});

test('openai-compatible sends no OpenAI key to another endpoint', () => {
	expect(
		openai_compatible.env_keys('https://api.openai.com/v1'),
	).toEqual(['OPENAI_API_KEY']);
	expect(
		openai_compatible.env_keys('https://api.groq.com/openai/v1'),
	).toEqual([]);
});

test('deepgram streams PCM and reports interim and final results', async () => {
	const audio: number[] = [];
	let protocol = '';

	server = Bun.serve({
		port: 0,
		fetch(req, srv) {
			protocol = req.headers.get('sec-websocket-protocol') ?? '';

			return srv.upgrade(req, {
				data: undefined,
				headers: { 'sec-websocket-protocol': 'token' },
			})
				? undefined
				: new Response('no', { status: 400 });
		},
		websocket: {
			message(ws, message) {
				if (message instanceof Uint8Array) {
					audio.push(message.byteLength);

					const result = (text: string, is_final: boolean) =>
						JSON.stringify({
							type: 'Results',
							is_final,
							channel: { alternatives: [{ transcript: text }] },
						});

					ws.send(result('hel', false));
					ws.send(result('hello', true));
				} else if (JSON.parse(message).type === 'CloseStream')
					ws.close();
			},
		},
	});

	const c = collect();

	const session = deepgram.open(
		{
			endpoint: `ws://127.0.0.1:${server.port}/v1/listen`,
			model: 'nova-3',
			key: 'dg-key',
		},
		c.on,
	);

	session.send(new Uint8Array(320));
	await Bun.sleep(100);
	await session.finish();

	expect(protocol).toBe('token, dg-key');
	expect(audio).toEqual([320]);
	expect(c.seen).toEqual([
		{ text: 'hel', final: false },
		{ text: 'hello', final: true },
	]);
	expect(c.errors).toEqual([]);
});

test('deepgram asks for the common PCM format', () => {
	const url = new URL(
		listen_url('wss://api.deepgram.com/v1/listen', 'nova-3'),
	);

	expect(Object.fromEntries(url.searchParams)).toMatchObject({
		model: 'nova-3',
		encoding: 'linear16',
		sample_rate: '16000',
		channels: '1',
		interim_results: 'true',
	});
});
