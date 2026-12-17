import {
	transcript_text,
	type Conversation,
	type ConversationOptions,
} from '@svarness/core';
import {
	peer_tool_names,
	workflow_advice_name,
	workflow_tool_name,
	type ExtraTool,
	type JsonObject,
	type UsageTotals,
} from '@svarness/domain';
import type {
	ExtensionContext,
	ExtensionSession,
} from '@svarness/domain/extension-api';
import {
	supports_audio,
	type ModelAccess,
	type run_call,
} from '@svarness/model';
import type { Redact } from '@svarness/observability';
import type { ExtensionAgentTeam } from '@svarness/domain/extension-api';
import type { Settings } from '../settings/settings.svelte.ts';

export type CommandSession = {
	session(): string | undefined;
	chat: Conversation;
	usage?(): UsageTotals;
	access: Pick<ModelAccess, 'configured' | 'models'>;
	settings: Pick<Settings, 'model_override' | 'session_model'>;
	team?: {
		team?: ExtensionAgentTeam;
		saves?: { session_of(name: string): string };
		peers?: { tools(): readonly ExtraTool[] };
		tools(): readonly ExtraTool[];
	};
	workflows?: { bound: ExtraTool; tools: readonly ExtraTool[] };
	tools?(name: string): readonly ExtraTool[];
	hooks?: ConversationOptions['hooks'];
	run_call: typeof run_call;
};

function command_calls(
	host: CommandSession,
	signal: AbortSignal,
	check: () => void,
	full_text: boolean,
) {
	const invoke = async (
		name: string,
		args: JsonObject = {},
		tools = () => host.team?.tools(),
	) => {
		const tool = tools()?.find(
			(candidate) => candidate.name === name,
		);

		if (!tool) throw new Error(`${name} is unavailable.`);

		if (tool === host.workflows?.bound) {
			const { action } = args;

			if (
				action !== 'inspect' &&
				action !== 'preview' &&
				action !== 'verify'
			)
				throw new Error(
					'Only inspect, preview and verify are available.',
				);
			args = { ...args, action };
		}

		const input = Object.freeze(structuredClone({ ...args }));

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
				full_text,
			},
			check,
		);

		const block = result.content[0];
		const text = block?.type === 'text' ? block.text : '';

		if (result.isError) throw new Error(text);

		return text;
	};

	return async (...args: Parameters<typeof invoke>) => {
		check();

		try {
			const text = await invoke(...args);
			check();

			return text;
		} catch (error) {
			check();

			const text =
				error instanceof Error ? error.message : String(error);

			throw new Error(host.chat.redact?.(text) ?? text);
		}
	};
}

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

export async function configured_models(
	access: CommandSession['access'],
	after_lookup?: () => void,
) {
	try {
		const configured = await access.configured();
		after_lookup?.();

		const models = configured.flatMap(({ provider }) =>
			access
				.models(provider)
				.map(({ id, name, thinking, context_window }) =>
					Object.freeze({
						provider,
						id,
						name,
						thinking: Object.freeze([...thinking]),
						...(context_window !== undefined && { context_window }),
					}),
				),
		);

		return Object.freeze(models);
	} catch {
		// Credential errors can include the private auth file path.
		throw new Error('Cannot list configured models.');
	}
}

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

export function extension_session(
	host: CommandSession,
	signal: AbortSignal,
	output: 'text' | 'structured' = 'text',
): ExtensionSession {
	const id = host.session();
	const team = host.team?.team;

	function check() {
		signal.throwIfAborted();

		if (host.session() !== id) throw new Error('Session changed.');
	}

	const call = command_calls(
		host,
		signal,
		check,
		output === 'structured',
	);

	const workflows = () => host.workflows?.tools;

	return {
		call_tool: (name, input) =>
			call(name, input, () => host.tools?.(name)),
		id() {
			check();

			return id;
		},
		usage() {
			check();

			if (!host.usage) throw new Error('Usage is unavailable.');

			return Object.freeze({ ...host.usage() });
		},
		history() {
			check();

			return command_history(host.chat);
		},
		model() {
			check();

			return selected_model(host);
		},
		async models() {
			check();

			try {
				return await configured_models(host.access, check);
			} finally {
				check();
			}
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
			list: () => call(peer_tool_names.list),
			send: (to, text) => call(peer_tool_names.send, { to, text }),
			inbox: () => call(peer_tool_names.inbox),
		},
		workflow: host.workflows && {
			advice: (case_name) =>
				call(
					workflow_advice_name,
					case_name === undefined ? {} : { case_name },
					workflows,
				),
			replay: (input) => call(workflow_tool_name, input, workflows),
		},
	};
}
