import { on, once } from 'node:events';
import { onTestFinished } from 'vite-plus/test';
import { WebSocket } from 'ws';
import {
	frame_text,
	type WebExtension,
} from '../routes/extension.ts';
import { open_test_web } from './server.ts';

export async function extension_page(extension: WebExtension) {
	const { get, host, cookie, origin } = await open_test_web(
		undefined,
		{
			extensions: [extension],
		},
	);

	const url = `ws://${host}/ext/${extension.id}/socket`;

	async function connect(
		headers: Record<string, string> = { cookie, origin },
	) {
		const socket = new WebSocket(url, { headers });
		onTestFinished(() => socket.close());
		// A question can arrive in the same read as the handshake.
		const messages = on(socket, 'message', { close: ['close'] });
		await once(socket, 'open');

		async function next() {
			const message = await messages.next();

			if (message.done) throw new Error('socket closed');

			return frame_text(message.value[0]);
		}

		return { socket, next };
	}

	return { get, origin, cookie, connect };
}
