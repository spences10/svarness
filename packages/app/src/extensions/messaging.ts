import type {
	ExtensionMessaging,
	ExtensionParticipant,
} from '@svarness/domain/harness-api';
import { coordinator, everyone } from '@svarness/domain';
import { peer_identity } from '@svarness/local';
import { observe_mail } from '@svarness/observability';
import { QueuedMail } from '../agent/queued-mail.svelte.ts';
import * as v from 'valibot';
import type { AppServices } from '../services.ts';
import type { SessionStores } from '../session-services.svelte.ts';
import { session_peer } from '../agent/session-peers.ts';
import { extension_session, type CommandSession } from './session.ts';

function live_participants(
	team: CommandSession['team'],
	services: AppServices,
) {
	const members: ExtensionParticipant[] = [];
	const saves = team?.saves;

	if (!saves) return members;

	for (const agent of team?.team?.agents ?? []) {
		if (!agent.accepts_messages) continue;
		members.push({
			kind: 'agent',
			id: saves.session_of(agent.name),
			owner: services.current_session(),
			name: agent.name,
			status: agent.status,
			workspace: services.workspace,
		});
	}

	return members;
}

export function messaging_port(
	channels: ReturnType<NonNullable<SessionStores['open_channels']>>,
	command: CommandSession,
	services: AppServices,
	notify: (message: string) => void,
	provider: AbortSignal,
): ExtensionMessaging {
	const { team } = command;
	const lifetime = () => services.session_signal!();
	const agents = () => live_participants(team, services);
	const local = new QueuedMail<string>(command.chat);

	return {
		get store() {
			return channels.store;
		},
		handoff(destination) {
			provider.throwIfAborted();

			return channels.handoff(v.parse(v.string(), destination));
		},
		redact(text) {
			provider.throwIfAborted();

			return channels.redact(v.parse(v.string(), text));
		},
		coordinator,
		everyone,
		lifetime,
		agents,
		notify,
		self: () => session_peer(services),
		record: observe_mail(services, 'room'),
		retain(peer) {
			if (
				peer.id === services.current_session() &&
				!services.session_title()
			)
				services.rename_session(peer.name);
		},
		async peers(signal) {
			const { peers } = extension_session(
				command,
				signal,
				'structured',
			);

			return peers
				? v.parse(
						v.array(peer_identity),
						JSON.parse(await peers.list()),
					)
				: [];
		},
		async deliver({ id }, text, signal, receipt) {
			signal.throwIfAborted();

			if (id === services.current_session() && receipt) {
				lifetime().addEventListener('abort', local.interrupt, {
					once: true,
				});
				local.deliver(id, text, undefined, receipt);

				return 'Queued';
			}

			const session = extension_session(command, signal);
			const agent = agents().find((candidate) => candidate.id === id);

			if (agent && session.agents)
				return session.agents.send(agent.name, text);

			if (session.peers) return session.peers.send(id, text);
			throw new Error('Recipient unavailable.');
		},
	};
}
