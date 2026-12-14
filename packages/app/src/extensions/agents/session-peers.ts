import type { PeerChannel } from '@svarness/domain';
import { open_peer_channel } from '@svarness/local';
import { PeerInbox } from '@svarness/team';
import type { AppServices } from '../../services.ts';

// Only the local coordinator gets these tools, not its agents or the demo.
export function connect_session_peers(
	workspace: string,
	services: AppServices,
) {
	const inbox = new PeerInbox(() => services.current_session());
	services.peer_notice = () => inbox.notice;
	let channel: PeerChannel;

	try {
		channel = open_peer_channel(
			() => ({
				workspace,
				id: services.current_session(),
				name: services.session_name?.() || 'Untitled',
			}),
			(mail) => inbox.receive(mail),
		);
	} catch (error) {
		// An unavailable IPC directory must not stop the local conversation.
		const unavailable = async () => {
			throw new Error(
				`Session messaging unavailable: ${error instanceof Error ? error.message : String(error)}`,
			);
		};

		channel = { list: unavailable, send: unavailable, close() {} };
	}

	return {
		tools: () => inbox.tools(channel),
		close: () => channel.close(),
	};
}
