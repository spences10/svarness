import type { Conversation } from '@svarness/core';
import { peer_identity, peer_letter } from '@svarness/local';
import * as v from 'valibot';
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
	const inbox = provider.peers({
		self: () => session_peer(services),
		queue: new QueuedMail(chat),
		parse_identity: (value) => v.parse(peer_identity, value),
		parse_letter: (value) => v.parse(peer_letter, value),
		record: observe_mail(services, 'peer'),
	});

	function switch_session() {
		const signal = services.session_signal?.();
		inbox.switch_session(!signal?.aborted);

		if (signal?.aborted) return;
		signal?.addEventListener('abort', switch_session, { once: true });
	}

	switch_session();
	const notice = () => inbox.notice;
	services.peer_notice = notice;

	return {
		tools: () => inbox.tools(),
		close: () => {
			if (services.peer_notice === notice)
				delete services.peer_notice;
			services
				.session_signal?.()
				?.removeEventListener('abort', switch_session);
			inbox.close();
		},
	};
}
