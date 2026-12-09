import { afterEach, expect, test } from 'vite-plus/test';
import * as v from 'valibot';
import type { Transcript } from '../provider.ts';
import { deepgram, listen_url } from './deepgram.ts';
import { openai_compatible } from './openai-compatible.ts';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocketServer } from 'ws';

let server: Server | undefined;
let sockets: WebSocketServer | undefined;

afterEach(() => {
	sockets?.close();
	server?.closeAllConnections();
	server?.close();
	server = undefined;
	sockets = undefined;
});

// Listens on a free port and returns it.
async function listen(target: Server) {
	await once(target.listen(0, '127.0.0.1'), 'listening');
	const address = target.address();

	if (!(address instanceof Object)) throw new Error('No port');

	return address.port;
}

// Serves `handler` on a free port and returns it.
function serve(
	handler: (req: Request) => Promise<Response> | Response,
) {
	server = createServer((incoming, outgoing) => {
		void (async () => {
			const headers = new Headers();

			for (const [name, value] of Object.entries(incoming.headers))
				if (value !== undefined)
					headers.set(name, [value].flat().join(', '));

			const response = await handler(
				new Request(`http://127.0.0.1${incoming.url}`, {
					method: incoming.method,
					headers,
					body: Buffer.concat(await incoming.toArray()),
				}),
			);

			outgoing.writeHead(
				response.status,
				Object.fromEntries(response.headers),
			);
			outgoing.end(Buffer.from(await response.arrayBuffer()));
		})();
	});

	return listen(server);
}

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

	const port = await serve(async (req) => {
		const form = await req.formData();
		const file = form.get('file');

		received = {
			auth: req.headers.get('authorization') ?? '',
			model: v.parse(v.string(), form.get('model')),
			size: file instanceof Blob ? file.size : -1,
		};

		return Response.json({ text: ' hello world ' });
	});

	const c = collect();

	const session = openai_compatible.open(
		{
			endpoint: `http://127.0.0.1:${port}/v1/`,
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
	const port = await serve(() => new Response('no', { status: 401 }));

	const c = collect();

	const session = openai_compatible.open(
		{
			endpoint: `http://127.0.0.1:${port}/v1`,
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

	server = createServer();
	sockets = new WebSocketServer({
		server,
		handleProtocols: () => 'token',
	});
	sockets.on('connection', (ws, req) => {
		protocol = req.headers['sec-websocket-protocol'] ?? '';
		ws.on('message', (bytes: Buffer, is_binary) => {
			if (is_binary) {
				audio.push(bytes.byteLength);

				const result = (text: string, is_final: boolean) =>
					JSON.stringify({
						type: 'Results',
						is_final,
						channel: { alternatives: [{ transcript: text }] },
					});

				ws.send(result('hel', false));
				ws.send(result('hello', true));
			} else if (JSON.parse(bytes.toString()).type === 'CloseStream')
				ws.close();
		});
	});
	const port = await listen(server);

	const c = collect();

	const session = deepgram.open(
		{
			endpoint: `ws://127.0.0.1:${port}/v1/listen`,
			model: 'nova-3',
			key: 'dg-key',
		},
		c.on,
	);

	session.send(new Uint8Array(320));
	await sleep(100);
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
