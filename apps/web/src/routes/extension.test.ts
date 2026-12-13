import { expect, test } from 'vite-plus/test';
import { extension_page } from '../test/extension.ts';
import type { WebExtension } from './extension.ts';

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

test('an extension state is JSON behind the token, and unknown ids are not found', async () => {
	const { get, origin } = await extension_page(echo);
	expect((await fetch(`${origin}/ext/echo/state`)).status).toBe(401);
	const state = await get('/ext/echo/state');
	expect(state.headers.get('content-type')).toBe('application/json');
	expect(state.headers.get('cache-control')).toBe('no-store');
	expect(await state.json()).toEqual({ ready: true });
	expect((await get('/ext/nope/state')).status).toBe(404);
});

test('a socket needs the token and the page Origin, then carries text and audio', async () => {
	const { connect, origin, cookie } = await extension_page(echo);
	await expect(connect({ origin })).rejects.toThrow('401');
	await expect(
		connect({ cookie, origin: 'http://evil.example' }),
	).rejects.toThrow('403');

	const { socket, next } = await connect();
	socket.send('finish');
	socket.send(new Uint8Array(640));
	expect(await next()).toBe('text:finish');
	expect(await next()).toBe('bytes:640');
});
