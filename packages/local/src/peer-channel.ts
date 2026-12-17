import {
	peer_text_limit,
	type MailOutcome,
	type PeerChannel,
	type PeerLetter,
	type SessionPeer,
} from '@svarness/domain';
import { hash, randomUUID } from 'node:crypto';
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from 'node:http';
import * as v from 'valibot';
import { has_control } from './file-checks.ts';
import {
	peer_id,
	peer_identity,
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

const max_offer_bytes = 512;

function receipt_status(res: ServerResponse, status: number) {
	res.writeHead(status).end();
}

function receipt_json(
	res: ServerResponse,
	body: PeerLetter | SessionPeer,
) {
	res
		.writeHead(200, { 'content-type': 'application/json' })
		.end(JSON.stringify(body));
}

async function read_json(req: IncomingMessage) {
	const chunks: Buffer[] = [];
	let size = 0;

	for await (const chunk of req) {
		size += chunk.length;

		if (size > max_offer_bytes) return undefined;
		chunks.push(chunk);
	}

	try {
		return JSON.parse(Buffer.concat(chunks).toString('utf8'));
	} catch {
		return undefined;
	}
}

function serve_unix(
	path: string,
	handle: (
		req: IncomingMessage,
		res: ServerResponse,
	) => Promise<void>,
) {
	const server = createServer((req, res) => void handle(req, res));

	server.on('error', () => {});
	server.listen(path);

	return server;
}

// Correlate both sides without recording the token that retrieves the letter.
const message_id = (token: string) => hash('sha256', token);

async function peer_target(
	{ online }: ReturnType<typeof peer_sockets>,
	{ from, to }: PeerLetter,
	signal: AbortSignal,
) {
	const targets = (await online(signal)).filter(
		({ peer }) => peer.id === to,
	);

	if (!targets.length) throw new Error('Recipient is not online.');

	if (targets.length !== 1 || to === from.id)
		throw new Error('This session ID is open more than once.');

	return targets[0].key;
}

async function offer_peer(
	{ request, instance }: ReturnType<typeof peer_sockets>,
	key: string,
	token: string,
	to: string,
	signal: AbortSignal,
): Promise<MailOutcome> {
	try {
		const res = await request(key, '', {
			method: 'POST',
			body: JSON.stringify({ sender: instance, token, to }),
			signal,
		});

		if (res.status === 204) return 'queued';

		if (res.status === 410 || res.status === 400) return 'failed';
	} catch {}

	return 'unconfirmed';
}

export function open_peer_channel(
	current: () => SessionPeer,
	receive: (mail: PeerLetter, id: string) => void,
	sent?: (
		id: string,
		from: string,
		to: string,
		outcome: MailOutcome,
	) => void,
): PeerChannel {
	const sockets = peer_sockets();
	const { instance, path, online, request } = sockets;
	const outbox = new Map<string, PeerLetter>();
	let closed = false;

	async function handle(req: IncomingMessage, res: ServerResponse) {
		const route = new URL(req.url ?? '/', 'http://localhost')
			.pathname;

		if (closed) return receipt_status(res, 410);

		if (req.method === 'GET') {
			if (route === '/') return receipt_json(res, current());
			const mail = outbox.get(route.slice(1));

			return mail
				? receipt_json(res, mail)
				: receipt_status(res, 404);
		}

		if (req.method !== 'POST' || route !== '/')
			return receipt_status(res, 404);

		try {
			const body = await read_json(req);

			if (body === undefined) return receipt_status(res, 400);
			const { sender, to, token } = v.parse(offer, body);

			if (to !== current().id || sender === instance)
				return receipt_status(res, 410);
			const response = await request(sender, token);

			if (!response.ok) return receipt_status(res, 410);
			const mail = v.parse(letter, await response.json());

			if (closed || mail.to !== to || to !== current().id)
				return receipt_status(res, 410);
			receive(mail, message_id(token));

			return receipt_status(res, 204);
		} catch {
			return receipt_status(res, 400);
		}
	}

	const server = serve_unix(path, handle);

	return {
		async list(signal) {
			return (await online(signal)).map(({ peer }) => peer);
		},
		async send(to, text, signal) {
			const mail = v.parse(letter, { from: current(), to, text });

			const token = randomUUID();
			let outcome: MailOutcome = 'failed';

			try {
				const target = await peer_target(sockets, mail, signal);
				outbox.set(token, mail);
				outcome = await offer_peer(
					sockets,
					target,
					token,
					to,
					signal,
				);

				if (outcome !== 'queued')
					throw new Error(
						'Receipt not confirmed; the recipient may have disconnected or its inbox may be full.',
					);
			} finally {
				outbox.delete(token);
				sent?.(message_id(token), mail.from.id, to, outcome);
			}
		},
		close() {
			closed = true;
			outbox.clear();
			server.close();
			server.closeAllConnections();
		},
	};
}
