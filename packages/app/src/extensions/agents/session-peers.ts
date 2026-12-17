import type { Conversation } from '@svarness/core';
import type { PeerChannel, PeerLetter } from '@svarness/domain';
import { open_peer_channel } from '@svarness/local';
import { PeerInbox } from '@svarness/team';
import type { AppServices } from '../../services.ts';

export function connect_session_peers(
	chat: Conversation,
	services: AppServices,
) {
	const inbox = new PeerInbox(() => services.current_session(), chat);
	const waiting = new Map<string, PeerLetter[]>();

	function switch_session() {
		const pending = inbox.take();

		if (pending.length) waiting.set(pending[0].to, pending);
		const signal = services.session_signal?.();

		if (signal?.aborted) return;
		const id = services.current_session();

		for (const mail of waiting.get(id) ?? []) inbox.receive(mail);

		waiting.delete(id);
		signal?.addEventListener('abort', switch_session, { once: true });
	}

	switch_session();
	services.peer_notice = () => inbox.notice;
	let channel: PeerChannel;

	try {
		channel = open_peer_channel(
			() => ({
				workspace: services.workspace,
				id: services.current_session(),
				name: services.session_name?.() || 'Untitled',
			}),
			(mail) => inbox.receive(mail),
		);
	} catch (error) {
		const unavailable = async () => {
			throw new Error(
				`Session messaging unavailable: ${error instanceof Error ? error.message : String(error)}`,
			);
		};

		channel = { list: unavailable, send: unavailable, close() {} };
	}

	return {
		tools: () => inbox.tools(channel),
		close: () => {
			services
				.session_signal?.()
				?.removeEventListener('abort', switch_session);
			channel.close();
		},
	};
}
