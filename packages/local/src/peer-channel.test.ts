import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_peer_channel } from './peer-channel.ts';
import { peer_sockets } from './peer-sockets.ts';

// Disconnect after send's own live probe, not just after session_list.
test('a successful lookup and even writing a request are not receipts', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-disconnect-'));
	const target = { id: randomUUID(), name: 'target' };
	const current = { id: randomUUID(), name: 'sender' };
	const attempts: string[] = [];

	const server = Bun.serve({
		unix: peer_sockets(dir).path,
		fetch(req, srv) {
			attempts.push(req.method);

			if (req.method === 'GET') return Response.json(target);
			void srv.stop(true);

			return new Response(null, { status: 503 });
		},
	});

	const sender = open_peer_channel(
		dir,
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
		expect(attempts).toEqual(['GET', 'POST']);
	} finally {
		sender.close();
		await server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
});
