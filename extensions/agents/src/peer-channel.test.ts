import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { ExtensionPeerHost, PeerLetter } from 'svarness';
import * as v from 'valibot';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { open_peer_channel } from './peer-channel.ts';
import { peer_id, peer_sockets } from './peer-sockets.ts';

const identity = v.object({
	id: peer_id,
	name: v.string(),
	workspace: v.string(),
});
const letter = v.object({
	from: identity,
	to: peer_id,
	text: v.string(),
});

function participant(
	name: string,
	workspace = `/projects/${randomUUID()}`,
) {
	const self = { id: randomUUID(), name, workspace };
	const received: { mail: PeerLetter; id: string }[] = [];
	const receipts: Parameters<ExtensionPeerHost['record']>[] = [];
	const host: Omit<ExtensionPeerHost, 'queue'> = {
		self: () => self,
		parse_identity: (value) => v.parse(identity, value),
		parse_letter: (value) => v.parse(letter, value),
		record: (...receipt) => receipts.push(receipt),
	};
	const channel = open_peer_channel(host, (mail, id) =>
		received.push({ mail, id }),
	);
	onTestFinished(() => channel.close());
	return { self, host, channel, received, receipts };
}

test('Unix peers discover one another and correlate the accepted letter with its receipt', async () => {
	const sender = participant('ana');
	const receiver = participant('ben', sender.self.workspace);
	const signal = new AbortController().signal;
	const peers = await sender.channel.list(signal);
	expect(
		peers.filter((p) => p.workspace === sender.self.workspace),
	).toEqual([receiver.self]);

	const to = receiver.self.id;
	await sender.channel.send(to, 'hello ben', signal);
	const from = sender.self;
	expect(receiver.received.map(({ mail }) => mail)).toEqual([
		{ from, to, text: 'hello ben' },
	]);
	expect(sender.received).toEqual([]);
	expect(sender.receipts).toEqual([
		[
			from.id,
			{ id: receiver.received[0].id, sender: from.id },
			to,
			'queued',
		],
	]);
});

test('a successful lookup and even writing a request are not receipts', async () => {
	const sender = participant('sender');
	const target = {
		id: randomUUID(),
		name: 'target',
		workspace: sender.self.workspace,
	};
	const attempts: string[] = [];
	const server = createServer((req, res) => {
		attempts.push(req.method ?? '');
		if (req.method === 'GET') {
			res.writeHead(200).end(JSON.stringify(target));
			return;
		}
		res.writeHead(503).end();
		server.close();
		server.closeAllConnections();
	});
	server.listen(peer_sockets(sender.host).path);
	onTestFinished(() => {
		server.close();
	});
	await once(server, 'listening');

	await expect(
		sender.channel.send(
			target.id,
			'Anyone there?',
			new AbortController().signal,
		),
	).rejects.toThrow('Receipt not confirmed');
	expect(sender.receipts.map((receipt) => receipt[3])).toEqual([
		'unconfirmed',
	]);
	expect(attempts[0]).toBe('GET');
	expect(attempts.filter((method) => method === 'POST')).toHaveLength(
		1,
	);
});

test('cancelling an offered message revokes the token without claiming delivery', async () => {
	const sender = participant('sender');
	const target = { ...sender.self, id: randomUUID() };
	const sockets = peer_sockets(sender.host);
	const controller = new AbortController();
	let offer: { sender: string; token: string } | undefined;
	const server = createServer((req, res) => {
		if (req.method === 'GET') return res.end(JSON.stringify(target));
		let body = '';
		req.setEncoding('utf8');
		req.on('data', (chunk) => {
			body += chunk;
		});
		req.once('end', () => {
			offer = JSON.parse(body);
			controller.abort(new Error('Stopped'));
		});
	});
	server.listen(sockets.path);
	onTestFinished(() => {
		server.close();
		server.closeAllConnections();
	});
	await once(server, 'listening');

	await expect(
		sender.channel.send(target.id, 'hello', controller.signal),
	).rejects.toThrow('Stopped');
	expect(sender.receipts[0][3]).toBe('unconfirmed');
	expect(
		await sockets.get(offer!.sender, offer!.token),
	).toBeUndefined();
});

test('a session change while fetching a token rejects the letter', async () => {
	const receiver = participant('recipient');
	const sockets = peer_sockets(receiver.host);
	const signal = sockets.lifetime.signal;
	const to = receiver.self.id;
	const target = (await sockets.online(signal)).find(
		({ peer }) => peer.id === to,
	)!;
	const token = randomUUID();
	const from = { ...receiver.self, id: randomUUID() };
	const server = createServer((req, res) => {
		if (req.url !== '/' + token) return res.writeHead(404).end();
		receiver.self.id = randomUUID();
		res
			.writeHead(200)
			.end(JSON.stringify({ from, to, text: 'hello' }));
	});
	server.listen(sockets.path);
	onTestFinished(() => {
		server.close();
	});
	await once(server, 'listening');

	expect(await sockets.offer(target.key, token, to, signal)).toBe(
		410,
	);
	expect(receiver.self.id).not.toBe(to);
	expect(receiver.received).toEqual([]);
});
