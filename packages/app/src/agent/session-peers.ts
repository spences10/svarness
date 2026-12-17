import type { Conversation } from '@svarness/core';
import type { PeerChannel } from '@svarness/domain';
import { open_peer_channel } from '@svarness/local';
import { observe_mail } from '@svarness/observability';
import type { ExtensionAgentProvider } from '@svarness/domain/extension-api';
import { QueuedMail } from './queued-mail.svelte.ts';
import type { AppServices } from '../services.ts';

export const session_peer = (services: AppServices) => ({
	workspace: services.workspace,
	id: services.current_session(),
	name: services.session_name?.() || 'Untitled',
});

export function connect_session_peers(
	chat: Conversation,
	services: AppServices,
	provider: ExtensionAgentProvider,
) {
	const inbox = provider.peers(
		() => services.current_session(),
		new QueuedMail(chat),
	);

	const record = observe_mail(services, 'peer');

	function switch_session() {
		const signal = services.session_signal?.();
		inbox.switch_session(!signal?.aborted);

		if (signal?.aborted) return;
		signal?.addEventListener('abort', switch_session, { once: true });
	}

	switch_session();
	const notice = () => inbox.notice;
	services.peer_notice = notice;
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
			if (services.peer_notice === notice)
				delete services.peer_notice;
			services
				.session_signal?.()
				?.removeEventListener('abort', switch_session);
			channel.close();
		},
	};
}
