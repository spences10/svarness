import type {
	ExtensionSession,
	HarnessApi,
	PeerLetter,
} from 'svarness';
import * as v from 'valibot';
import { peer_identity, peer_letter } from './peer-host.ts';
import { PeerInbox } from './peer-inbox.ts';
import { support } from './support.ts';
import type { Team } from './team.ts';
import { bindings } from './tools.ts';

export type MessagingApi = Pick<
	HarnessApi,
	| 'interactive'
	| 'session'
	| 'conversations'
	| 'on'
	| 'provide'
	| 'provided'
	| 'inbox'
	| 'register_notice'
>;

export function register_messaging(
	api: MessagingApi,
	current: () => Team | undefined,
) {
	let inbox: PeerInbox | undefined;
	if (!api.interactive) return () => undefined;
	const sessions = new Map<string, ExtensionSession>();
	const lifetime = new AbortController();
	const letter = peer_letter(support.peer_text_limit);

	function session(signal = lifetime.signal) {
		const handle = api.session(signal);
		if (!handle) throw new Error('No active session for messaging.');
		return handle;
	}

	function agents() {
		const scope = api.conversations();
		const team = current();
		if (!scope || !team) return [];
		const workspace = session().identity().workspace;
		return team.agents.flatMap((agent) => {
			if (!agent.accepts_messages) return [];
			const id = scope.session_of(agent.name);
			return id
				? [{ id, name: agent.name, status: agent.status, workspace }]
				: [];
		});
	}

	api.register_notice(() => inbox?.notice ?? '');
	api.provide('agents.messaging', {
		self: () => session().identity(),
		agents,
		async peers(signal: AbortSignal) {
			const { name, input } = bindings.peers.list();
			const result = await session(signal).call_tool(name, input, {
				structured: true,
			});
			return v.parse(v.array(peer_identity), JSON.parse(result));
		},
		send(id: string, text: string, signal: AbortSignal) {
			const agent = agents().find((item) => item.id === id);
			const { name, input } = agent
				? bindings.agents.send(agent.name, text)
				: bindings.peers.send(id, text);
			return session(signal).call_tool(name, input);
		},
	});
	api.on('session_start', ({ id, signal }) => {
		const handle = api.session(signal);
		if (!handle) return;
		sessions.set(id, handle);
		inbox ??= new PeerInbox(
			{
				self: () => session().identity(),
				queue: api.inbox<PeerLetter>(),
				parse_identity: (value) => v.parse(peer_identity, value),
				parse_letter: (value) => v.parse(letter, value),
				record: (local, post, recipient, outcome) =>
					sessions
						.get(local)
						?.record_delivery('peer', post, recipient, outcome),
			},
			support,
			() => api.provided('agents.peer-format'),
		);
		inbox.switch_session(true);
	});
	api.on('session_end', () => inbox?.switch_session(false));
	api.on('dispose', () => {
		lifetime.abort();
		inbox?.close();
		sessions.clear();
	});
	return () => inbox;
}
