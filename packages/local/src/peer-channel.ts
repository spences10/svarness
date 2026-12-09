import {
	peer_text_limit,
	type PeerChannel,
	type PeerLetter,
	type SessionPeer,
} from '@svarness/core';
import { randomUUID } from 'node:crypto';
import * as v from 'valibot';
import { has_control } from './file-checks.ts';
import {
	peer_identity,
	peer_id,
	peer_sockets,
} from './peer-sockets.ts';

const letter = v.strictObject({
	from: peer_identity,
	to: peer_id,
	text: v.pipe(
		v.string(),
		v.minLength(1),
		v.maxLength(peer_text_limit),
		v.check((s) => !has_control(s, true)),
	),
});

const offer = v.strictObject({
	sender: peer_id,
	token: peer_id,
	to: peer_id,
});

const receipt_status = (status: number) =>
	new Response(null, { status });

// A receiver pulls a single outstanding letter from its sender's socket.
// The offer cannot supply a display name, message body, or tool invocation.
export function open_peer_channel(
	workspace: string,
	current: () => SessionPeer,
	receive: (mail: PeerLetter) => void,
): PeerChannel {
	const { instance, path, online, request } = peer_sockets(workspace);
	const outbox = new Map<string, PeerLetter>();
	let closed = false;

	const server = Bun.serve({
		unix: path,
		maxRequestBodySize: 512,
		async fetch(req) {
			const route = new URL(req.url).pathname;

			if (closed) return receipt_status(410);

			if (req.method === 'GET') {
				if (route === '/') return Response.json(current());
				const mail = outbox.get(route.slice(1));

				return mail ? Response.json(mail) : receipt_status(404);
			}

			if (req.method !== 'POST' || route !== '/')
				return receipt_status(404);

			try {
				const { sender, to, token } = v.parse(
					offer,
					await req.json(),
				);

				if (to !== current().id || sender === instance)
					return receipt_status(410);
				const response = await request(sender, token);

				if (!response.ok) return receipt_status(410);
				const mail = v.parse(letter, await response.json());

				// /new, /resume, /reload or quit while fetching the letter.
				if (closed || mail.to !== to || to !== current().id)
					return receipt_status(410);
				receive(mail);

				return receipt_status(204);
			} catch {
				return receipt_status(400);
			}
		},
	});

	return {
		async list(signal) {
			return (await online(signal)).map(({ peer }) => peer);
		},
		async send(to, text, signal) {
			const mail = v.parse(letter, { from: current(), to, text });

			const targets = (await online(signal)).filter(
				({ peer }) => peer.id === to,
			);

			if (!targets.length)
				throw new Error('Recipient is not online in this workspace.');

			if (targets.length !== 1 || to === mail.from.id)
				throw new Error('This session ID is open more than once.');
			const token = randomUUID();
			outbox.set(token, mail);

			try {
				const res = await request(targets[0].key, '', {
					method: 'POST',
					body: JSON.stringify({ sender: instance, token, to }),
					signal,
				});

				if (res.status === 204) return;
			} catch {
				/* No receipt, even if the request was written. Never retry. */
			} finally {
				outbox.delete(token);
			}

			throw new Error(
				'Receipt not confirmed; the recipient may have disconnected or its inbox may be full.',
			);
		},
		close() {
			closed = true;
			outbox.clear();
			void server.stop(true);
		},
	};
}
