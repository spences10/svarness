import { Conversation, type ChatModel } from '@svarness/core';
import { afterEach, expect, test } from 'vite-plus/test';
import { WebSocket } from 'ws';
import { frame_text } from './extension-routes.ts';
import { start_web, type WebExtension } from './server.svelte.ts';
import { TestSettings } from './test-settings.svelte.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const quiet: ChatModel = { async reply() {} };
const running: { stop(): void }[] = [];

afterEach(() => {
	for (const r of running.splice(0)) r.stop();
});

// An extension that echoes text and counts audio bytes.
const echo: WebExtension = {
	id: 'echo',
	state: () => ({ ready: true }),
	socket: (peer) => ({
		message: (data) =>
			peer.send(
				data instanceof Uint8Array
					? `bytes:${data.byteLength}`
					: `text:${data}`,
			),
		close() {},
	}),
};

async function open() {
	const conversation = new Conversation({ model: quiet });

	const web = await start_web({
		conversation,
		services: {
			usage: () => {
				throw new Error('none');
			},
			read_file: async () => '',
		},
		settings: new TestSettings(),
		themes: [],
		extensions: [echo],
	});

	running.push(web, { stop: () => conversation.dispose() });
	const base = new URL(web.url);
	const token = base.searchParams.get('token')!;

	return {
		origin: base.origin,
		host: base.host,
		cookie: `svarness_web=${token}`,
	};
}

// Opens a socket with the given headers; undefined when it is refused.
function connect(
	url: string,
	headers: Record<string, string>,
): Promise<{ socket: WebSocket; messages: string[] } | undefined> {
	return new Promise((resolve) => {
		const socket = new WebSocket(url, { headers });
		const messages: string[] = [];
		socket.on('message', (data) => messages.push(frame_text(data)));
		socket.on('open', () => resolve({ socket, messages }));
		socket.on('error', () => resolve(undefined));
	});
}

test('an extension state is JSON behind the token, and unknown ids are not found', async () => {
	const s = await open();

	expect((await fetch(`${s.origin}/ext/echo/state`)).status).toBe(
		401,
	);

	const state = await fetch(`${s.origin}/ext/echo/state`, {
		headers: { cookie: s.cookie },
	});

	expect(state.headers.get('content-type')).toBe('application/json');
	expect(state.headers.get('cache-control')).toBe('no-store');
	expect(await state.json()).toEqual({ ready: true });

	expect(
		(
			await fetch(`${s.origin}/ext/nope/state`, {
				headers: { cookie: s.cookie },
			})
		).status,
	).toBe(404);
});

test('a socket needs the token and the page Origin, then carries text and audio', async () => {
	const s = await open();
	const url = `ws://${s.host}/ext/echo/socket`;

	expect(await connect(url, { origin: s.origin })).toBe(undefined);
	expect(
		await connect(url, {
			cookie: s.cookie,
			origin: 'http://evil.example',
		}),
	).toBe(undefined);

	const open_socket = await connect(url, {
		cookie: s.cookie,
		origin: s.origin,
	});

	if (!open_socket) throw new Error('not opened');
	open_socket.socket.send('finish');
	open_socket.socket.send(new Uint8Array(640));

	for (let i = 0; i < 50 && open_socket.messages.length < 2; i++)
		await sleep(10);

	expect(open_socket.messages).toEqual(['text:finish', 'bytes:640']);
	open_socket.socket.close();
});
