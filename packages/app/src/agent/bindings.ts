import { peer_tool_names } from '@svarness/domain';
import type {
	ExtensionAgentBindings,
	ExtensionSession,
	ExtensionToolCall,
} from '@svarness/domain/extension-api';
import type { TeamSlot } from './slot.ts';

// Providers published before operation bindings used these calls.
export const legacy_bindings: ExtensionAgentBindings = {
	agents: {
		spawn: (input) => ({ name: 'agent_spawn', input }),
		send: (to, message) => ({
			name: 'agent_send',
			input: { to, message },
		}),
		wait: (names, timeout_seconds) => ({
			name: 'agent_wait',
			input: {
				...(names !== undefined && { names }),
				...(timeout_seconds !== undefined && { timeout_seconds }),
			},
		}),
		stop: (name) => ({ name: 'agent_stop', input: { name } }),
		read: (id) => ({ name: 'agent_read', input: { id } }),
	},
	peers: {
		list: () => ({ name: peer_tool_names.list, input: {} }),
		send: (to, text) => ({
			name: peer_tool_names.send,
			input: { to, text },
		}),
		inbox: () => ({ name: peer_tool_names.inbox, input: {} }),
	},
};

export function agent_clients(
	current: () => TeamSlot | undefined,
	check: () => void,
	call: (
		resolve: () => ExtensionToolCall,
		active: () => void,
	) => Promise<string>,
): Pick<ExtensionSession, 'agents' | 'peers'> {
	const slot = current();

	if (!slot) return {};
	const { team, peers, bindings, tool_names } = slot;

	const client = (available: () => boolean) => {
		const active = () => {
			check();

			if (current() !== slot || !available())
				throw new Error('Agent provider is unavailable.');
		};

		const run = (resolve: () => ExtensionToolCall) =>
			call(() => {
				const { name, input } = resolve();

				if (!tool_names.includes(name))
					throw new Error(`${name} is unavailable.`);

				return { name, input };
			}, active);

		return { active, run };
	};

	const agents = client(() => slot.team === team);
	const inbox = client(() => slot.peers === peers);

	return {
		agents: team && {
			list() {
				agents.active();

				return Object.freeze(
					team.agents.map(({ name, status, latest_status }) =>
						Object.freeze({ name, status, latest_status }),
					),
				);
			},
			spawn: (input) =>
				agents.run(() => bindings.agents.spawn(input)),
			send: (to, text) =>
				agents.run(() => bindings.agents.send(to, text)),
			wait: (names, timeout) =>
				agents.run(() => bindings.agents.wait(names, timeout)),
			stop: (name) => agents.run(() => bindings.agents.stop(name)),
			read: (id) => agents.run(() => bindings.agents.read(id)),
		},
		peers: peers && {
			list: () => inbox.run(() => bindings.peers.list()),
			send: (to, text) =>
				inbox.run(() => bindings.peers.send(to, text)),
			inbox: () => inbox.run(() => bindings.peers.inbox()),
		},
	};
}
