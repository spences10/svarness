import {
	transcript_text,
	type Conversation,
	type ConversationOptions,
} from '@svarness/core';
import {
	workflow_advice_name,
	workflow_tool_name,
	type ExtraTool,
	type JsonObject,
} from '@svarness/domain';
import type {
	ExtensionContext,
	ExtensionSession,
} from '@svarness/domain/extension-api';
import { supports_audio, type run_call } from '@svarness/model';
import type { Redact } from '@svarness/observability';
import type { Team } from '@svarness/team';
import type { Settings } from '../settings/settings.svelte.ts';

export type CommandSession = {
	session(): string | undefined;
	chat: Conversation;
	settings: Pick<Settings, 'model_override' | 'session_model'>;
	team?: {
		team?: Team;
		peers?: { tools(): readonly ExtraTool[] };
		tools(): readonly ExtraTool[];
	};
	workflows?: { tools: readonly ExtraTool[] };
	hooks?: ConversationOptions['hooks'];
	run_call: typeof run_call;
};

// Use the same dispatcher, tool hooks, argument checks and result limits as
// chat. Only look in the owning extension, never in other files' tools.
function command_calls(
	host: CommandSession,
	signal: AbortSignal,
	check: () => void,
) {
	return async (name: string, args: JsonObject = {}) => {
		check();
		// Snapshot before checking: an accessor, caller or hook must not
		// turn a preview into a paid run while an approval is pending.
		const input = Object.freeze(structuredClone({ ...args }));

		if (
			name === workflow_tool_name &&
			input.action !== 'inspect' &&
			input.action !== 'preview' &&
			input.action !== 'verify'
		)
			throw new Error(
				'Only inspect, preview and verify are available.',
			);

		const tools =
			name === workflow_tool_name || name === workflow_advice_name
				? host.workflows?.tools
				: host.team?.tools();

		const tool = tools?.find((candidate) => candidate.name === name);

		if (!tool) throw new Error(`${name} is unavailable.`);

		const { result } = await host.run_call(
			{
				type: 'toolCall',
				id: crypto.randomUUID(),
				name,
				arguments: input,
			},
			{
				messages: [],
				on_event() {},
				signal,
				hooks: host.hooks?.(),
				extra_tools: [tool],
			},
			// The session may have changed while waiting for a hook.
			check,
		);

		check();
		const block = result.content[0];
		const text = block?.type === 'text' ? block.text : '';

		if (result.isError) throw new Error(text);

		return text;
	};
}

// A slash command sees transcript text only, not provider messages,
// credentials, attachments, file contents or hidden thinking.
function command_history(chat: Conversation) {
	const redact: Redact | undefined = chat.redact;
	const mask = redact?.snapshot?.() ?? redact;

	return Object.freeze(
		chat.messages.map((message) => {
			const text = transcript_text(message);

			return Object.freeze({
				role: message.role,
				text: mask?.(text) ?? text,
			});
		}),
	);
}

const selected_model = ({
	settings,
}: Pick<CommandSession, 'settings'>) =>
	Object.freeze({
		...settings.session_model.value,
		...settings.model_override,
	});

// Bind a recording to the chat and destination active when the user started it.
export function extension_audio(
	host: Pick<CommandSession, 'settings' | 'chat' | 'session'>,
	signal: AbortSignal,
	focused: () => boolean,
): ExtensionContext['audio'] {
	const target = selected_model(host);
	const { chat } = host;

	if (!supports_audio(target) || chat.phase !== 'idle') return;
	const id = host.session();
	const messages = chat.messages;
	const last = messages.at(-1);

	return {
		async send(wav, text) {
			signal.throwIfAborted();

			if (
				!focused() ||
				host.session() !== id ||
				chat.messages !== messages ||
				messages.at(-1) !== last
			)
				throw new Error(
					'The conversation changed. Recording not sent.',
				);
			await chat.send_audio(wav, target, text);
		},
	};
}

// Only user-invoked commands receive this port. Each invocation is scoped
// to the current session; the host aborts its signal on switch or unload.
export function extension_session(
	host: CommandSession,
	signal: AbortSignal,
): ExtensionSession {
	const id = host.session();
	const team = host.team?.team;

	function check() {
		signal.throwIfAborted();

		if (host.session() !== id) throw new Error('Session changed.');
	}

	const call = command_calls(host, signal, check);

	return {
		id() {
			check();

			return id;
		},
		history() {
			check();

			return command_history(host.chat);
		},
		model() {
			check();

			return selected_model(host);
		},
		agents: team && {
			list() {
				check();

				return Object.freeze(
					team.agents.map(({ name, status, latest_status }) =>
						Object.freeze({ name, status, latest_status }),
					),
				);
			},
			spawn: (input) => call('agent_spawn', input),
			send: (to, message) => call('agent_send', { to, message }),
			wait: (names, timeout_seconds) =>
				call('agent_wait', {
					...(names !== undefined && { names }),
					...(timeout_seconds !== undefined && { timeout_seconds }),
				}),
			stop: (name) => call('agent_stop', { name }),
			read: (id) => call('agent_read', { id }),
		},
		peers: host.team?.peers && {
			list: () => call('session_list'),
			send: (to, text) => call('session_send', { to, text }),
			inbox: () => call('session_inbox'),
		},
		workflow: host.workflows && {
			advice: (case_name) =>
				call(
					workflow_advice_name,
					case_name === undefined ? {} : { case_name },
				),
			replay: (input) => call(workflow_tool_name, input),
		},
	};
}
