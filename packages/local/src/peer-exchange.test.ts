import { expect, test } from 'vite-plus/test';
import { randomUUID } from 'node:crypto';
import { until } from '@svarness/test-support';
import { open_peer_channel } from './peer-channel.ts';
import type { PeerLetter } from '@svarness/domain';

// Two sessions in one workspace, each on its own real Unix socket.
test('two peers find each other and exchange a message over Unix sockets', async () => {
	const workspace = `/projects/${randomUUID()}`;
	const ana = { id: randomUUID(), name: 'ana', workspace };
	const ben = { id: randomUUID(), name: 'ben', workspace };
	const inbox: PeerLetter[] = [];

	const sender = open_peer_channel(
		() => ana,
		() => {
			throw new Error('ana has no mail');
		},
	);

	const receiver = open_peer_channel(
		() => ben,
		(mail) => inbox.push(mail),
	);

	try {
		const peers = await sender.list(new AbortController().signal);
		expect(peers.filter((p) => p.workspace === workspace)).toEqual([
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
	}
});
