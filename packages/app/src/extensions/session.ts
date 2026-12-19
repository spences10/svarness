import {
	transcript_text,
	type Conversation,
	type ConversationOptions,
} from '@svarness/core';
import type { ExtraTool, UsageTotals } from '@svarness/domain';
import type {
	ExtensionContext,
	ExtensionSession,
	ExtensionToolCall,
} from '@svarness/domain/harness-api';
import {
	supports_audio,
	type ModelAccess,
	type run_call,
} from '@svarness/model';
import type { Redact } from '@svarness/observability';
import { agent_clients } from '../agent/bindings.ts';
import type { TeamSlot } from '../agent/slot.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import {
	is_replay,
	type RegisteredTools,
} from './registered-tools.ts';

export type CommandSession = {
	session(): string | undefined;
	chat: Conversation;
	usage?(): UsageTotals;
	access: Pick<ModelAccess, 'configured' | 'models'>;
	settings: Pick<Settings, 'model_override' | 'session_model'>;
	team?: TeamSlot;
	workflows?: RegisteredTools['workflows'];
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
		{ name, input: args }: ExtensionToolCall,
		active: () => void,
		tools: (name: string) => readonly ExtraTool[] | undefined,
	) => {
		const tool = tools(name)?.find(
			(candidate) => candidate.name === name,
		);

		if (!tool) throw new Error(`${name} is unavailable.`);

		if (is_replay(tool)) {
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
			active,
		);

		const block = result.content[0];
		const text = block?.type === 'text' ? block.text : '';

		if (result.isError) throw new Error(text);

		return text;
	};

	return async (
		resolve: () => ExtensionToolCall,
		active = check,
		tools = (name: string) => host.tools?.(name),
	) => {
		active();

		try {
			const text = await invoke(resolve(), active, tools);
			active();

			return text;
		} catch (error) {
			active();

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

	const workflow = host.workflows;

	const workflows = () => {
		const current = host.workflows;

		if (current?.bound === workflow?.bound) return current?.tools;
	};

	return {
		call_tool: (name, input = {}) => call(() => ({ name, input })),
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
		...agent_clients(() => host.team, check, call),
		workflow: workflow && {
			advice: (case_name) =>
				call(
					(): ExtensionToolCall => ({
						name: workflow.advice,
						input: case_name === undefined ? {} : { case_name },
					}),
					check,
					workflows,
				),
			replay: (input) =>
				call(
					() => ({ name: workflow.bound.name, input }),
					check,
					workflows,
				),
		},
	};
}
