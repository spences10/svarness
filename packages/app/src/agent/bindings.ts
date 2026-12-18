import {
	agent_post_kinds,
	agent_tools,
	coordinator,
	everyone,
	peer_text_limit,
	type Mail,
} from '@svarness/domain';
import type {
	ExtensionAgentBindings,
	ExtensionSession,
	ExtensionToolCall,
	HarnessApi,
} from '@svarness/domain/harness-api';
import {
	delivered_text,
	system,
	with_commands,
} from './mail-text.ts';
import type { TeamSlot } from './slot.ts';

const legacy_peer_names = {
	list: 'session_list',
	send: 'session_send',
	inbox: 'session_inbox',
} as const;

// Providers published before operation bindings used these calls.
const legacy_bindings: ExtensionAgentBindings = {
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
		list: () => ({ name: legacy_peer_names.list, input: {} }),
		send: (to, text) => ({
			name: legacy_peer_names.send,
			input: { to, text },
		}),
		inbox: () => ({ name: legacy_peer_names.inbox, input: {} }),
	},
};

const preview_chars = 1500;

function legacy_preview(mail: Mail) {
	if (mail.text.length <= preview_chars) return delivered_text(mail);
	const { name } = legacy_bindings.agents.read(mail.id);

	const preview = delivered_text({
		...mail,
		text: mail.text.slice(0, preview_chars),
	});

	return `${preview}…\n[${preview_chars} of ${mail.text.length} characters. ${name}({ "id": "${mail.id}" }) returns the rest.]`;
}

export function bind_provider(
	create: Parameters<HarnessApi['register_agents']>[0],
) {
	// The factory can capture the formatter before it returns its bindings.
	let format = delivered_text;

	const provider = create({
		coordinator,
		everyone,
		system,
		delivered_text: (mail) => format(mail),
		with_commands,
		agent_tools: [...agent_tools],
		post_kinds: [...agent_post_kinds],
		peer_names: { ...legacy_peer_names },
		peer_text_limit,
	});

	const bindings = provider.bindings ?? legacy_bindings;

	if (bindings === legacy_bindings) format = legacy_preview;

	return { provider, bindings };
}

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
