import { expect, test } from 'vite-plus/test';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { until } from '@svarness/test-support';
import { open_peer_channel } from './peer-channel.ts';
import type { PeerLetter } from '@svarness/core';

// Two sessions in one workspace, each on its own real Unix socket.
test('two peers find each other and exchange a message over Unix sockets', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-exchange-'));
	const ana = { id: randomUUID(), name: 'ana' };
	const ben = { id: randomUUID(), name: 'ben' };
	const inbox: PeerLetter[] = [];

	const sender = open_peer_channel(
		dir,
		() => ana,
		() => {
			throw new Error('ana has no mail');
		},
	);

	const receiver = open_peer_channel(
		dir,
		() => ben,
		(mail) => inbox.push(mail),
	);

	try {
		expect(await sender.list(new AbortController().signal)).toEqual([
			ben,
		]);

		await sender.send(
			ben.id,
			'hello ben',
			new AbortController().signal,
		);
		await until(() => inbox.length === 1);

		expect(inbox).toEqual([
			{ from: ana, to: ben.id, text: 'hello ben' },
		]);
	} finally {
		sender.close();
		receiver.close();
		await rm(dir, { recursive: true, force: true });
	}
});
