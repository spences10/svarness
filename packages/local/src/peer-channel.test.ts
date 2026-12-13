import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_peer_channel } from './peer-channel.ts';
import { peer_sockets } from './peer-sockets.ts';

// Disconnect after send's own live probe, not just after session_list.
test('a successful lookup and even writing a request are not receipts', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-disconnect-'));
	const target = { id: randomUUID(), name: 'target', workspace: dir };

	const current = {
		id: randomUUID(),
		name: 'sender',
		workspace: dir,
	};

	const attempts: string[] = [];

	const server = createServer((req, res) => {
		attempts.push(req.method ?? '');

		if (req.method === 'GET') {
			res
				.writeHead(200, { 'content-type': 'application/json' })
				.end(JSON.stringify(target));

			return;
		}

		// Accept the offer, then vanish before any receipt.
		res.writeHead(503).end();
		server.close();
		server.closeAllConnections();
	});

	server.listen(peer_sockets().path);
	await once(server, 'listening');

	const sender = open_peer_channel(
		() => current,
		() => {
			throw new Error('Unexpected incoming mail');
		},
	);

	try {
		await rejects(
			sender.send(
				target.id,
				'Anyone there?',
				new AbortController().signal,
			),
			/Receipt not confirmed/,
		);
		// Other sessions may also probe the server, but only the sender posts.
		expect(attempts[0]).toBe('GET');
		expect(
			attempts.filter((method) => method === 'POST'),
		).toHaveLength(1);
	} finally {
		sender.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
