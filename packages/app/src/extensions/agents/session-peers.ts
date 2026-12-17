import type { Conversation } from '@svarness/core';
import type { PeerChannel } from '@svarness/domain';
import { open_peer_channel } from '@svarness/local';
import { observe_mail } from '@svarness/observability';
import { PeerInbox } from '@svarness/team';
import type { AppServices } from '../../services.ts';

export const session_peer = (services: AppServices) => ({
	workspace: services.workspace,
	id: services.current_session(),
	name: services.session_name?.() || 'Untitled',
});

export function connect_session_peers(
	chat: Conversation,
	services: AppServices,
) {
	const inbox = new PeerInbox(() => services.current_session(), chat);
	const waiting = new Map<string, ReturnType<PeerInbox['detach']>>();

	const record = observe_mail(services, 'peer');

	function switch_session() {
		const pending = inbox.detach();

		if (pending.length) waiting.set(pending[0].mail.to, pending);
		const signal = services.session_signal?.();

		if (signal?.aborted) return;
		const id = services.current_session();

		for (const { mail, on_delivery } of waiting.get(id) ?? [])
			inbox.receive(mail, on_delivery);

		waiting.delete(id);
		signal?.addEventListener('abort', switch_session, { once: true });
	}

	switch_session();
	services.peer_notice = () => inbox.notice;
	let channel: PeerChannel;

	try {
		channel = open_peer_channel(
			() => session_peer(services),
			(mail, id) =>
				inbox.receive(mail, (outcome) =>
					record(
						mail.to,
						{ id, sender: mail.from.id },
						mail.to,
						outcome,
					),
				),
			(id, from, to, outcome) =>
				record(from, { id, sender: from }, to, outcome),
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
