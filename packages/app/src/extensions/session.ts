import {
	error_text,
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
	parse_model_id,
	supports_audio,
	type ModelAccess,
	type run_call,
} from '@svarness/model';
import type { ObservabilityStore } from '@svarness/observability';
import {
	observe_mail,
	redaction_snapshot,
} from '@svarness/observability';
import { QueuedMail } from '../agent/queued-mail.svelte.ts';
import type { AppServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { extension_changes, extension_parts } from './reply.ts';
import { session_records } from './session-records.ts';

export type CommandSession = {
	session(): string | undefined;
	chat: Conversation;
	usage?(): UsageTotals;
	services?: Pick<
		AppServices,
		| 'session_name'
		| 'session_title'
		| 'rename_session'
		| 'workspace'
		| 'record_delivery'
		| 'session_signal'
	>;
	legacy?: ExtensionSession['legacy'];
	access: Pick<ModelAccess, 'configured' | 'models' | 'classify'>;
	settings: Pick<
		Settings,
		'session_model' | 'classifier' | 'requests'
	>;
	cwd?: string;
	log?: Pick<ObservabilityStore, 'model_history'>;
	trace?: AppServices['trace'];
	trust?: AppServices['trust'];
	tools?(name: string): readonly ExtraTool[];
	hooks?: ConversationOptions['hooks'];
	run_call: typeof run_call;
};

function command_calls(
	host: CommandSession,
	signal: AbortSignal,
	check: () => void,
): ExtensionSession['call_tool'] {
	const invoke = async (
		{ name, input: args }: ExtensionToolCall,
		full_text: boolean,
	) => {
		const tool = host
			.tools?.(name)
			?.find((candidate) => candidate.name === name);

		if (!tool) throw new Error(`${name} is unavailable.`);

		const input = Object.freeze(structuredClone({ ...args }));
		tool.check_command?.(structuredClone(input));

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
				// An extension can call a tool the model reaches only by script.
				extra_tools: [{ ...tool, codemode: 'also' }],
				full_text,
			},
			check,
		);

		const block = result.content[0];
		const text = block?.type === 'text' ? block.text : '';

		if (result.isError) throw new Error(text);

		return text;
	};

	return async (name, input = {}, options) => {
		check();

		try {
			const text = await invoke(
				{ name, input },
				options?.structured === true,
			);

			check();

			return text;
		} catch (error) {
			check();
			const text = error_text(error);

			throw new Error(host.chat.redact?.(text) ?? text);
		}
	};
}

function command_history(
	chat: Conversation,
	options?: Parameters<ExtensionSession['history']>[0],
) {
	const mask = chat.redact && redaction_snapshot(chat.redact);

	return Object.freeze(
		chat.messages.map((message) => {
			const text = transcript_text(message);

			return Object.freeze({
				role: message.role,
				text: mask?.(text) ?? text,
				...(options?.structured && extension_parts(message, mask)),
				...(options?.changes && extension_changes(message, mask)),
			});
		}),
	);
}

const selected_model = ({
	settings,
}: Pick<CommandSession, 'settings'>) =>
	Object.freeze(settings.session_model.effective());

export async function configured_models(
	access: Pick<ModelAccess, 'configured' | 'models'>,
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
): ExtensionSession {
	const id = host.session();

	let queue: QueuedMail<string> | undefined;

	function check() {
		signal.throwIfAborted();

		if (host.session() !== id) throw new Error('Session changed.');
	}

	return {
		call_tool: command_calls(host, signal, check),
		id() {
			check();

			return id;
		},
		identity() {
			check();

			if (!host.services || !id)
				throw new Error('No active session.');

			return {
				id,
				workspace: host.services.workspace,
				name: host.services.session_name?.() || 'Untitled',
			};
		},
		title() {
			check();

			return host.services?.session_title()?.title;
		},
		rename(title) {
			check();

			if (!host.services) throw new Error('No active session.');

			return host.services.rename_session(title);
		},
		enqueue(text, receipt, display) {
			check();

			if (!queue) {
				queue = new QueuedMail(host.chat);
				const lifetime = host.services?.session_signal?.() ?? signal;
				lifetime.addEventListener('abort', queue.interrupt, {
					once: true,
				});
			}

			// Extension mail remains a delivery even without a display override.
			queue.deliver(text, text, {}, receipt, display);
		},
		record_delivery(channel, post, recipient, outcome) {
			// A queued message may settle after the initiating call has ended.
			if (host.services && id)
				observe_mail(host.services, channel)(
					id,
					post,
					recipient,
					outcome,
				);
		},
		legacy(key, destination) {
			check();

			if (!host.legacy)
				throw new Error('Legacy data is unavailable.');

			return host.legacy(key, destination);
		},
		usage() {
			check();

			if (!host.usage) throw new Error('Usage is unavailable.');

			return Object.freeze({ ...host.usage() });
		},
		history(options) {
			check();

			return command_history(host.chat, options);
		},
		model() {
			check();

			return selected_model(host);
		},
		async classify({ state, questions, signal: cancel }) {
			const selection = parse_model_id(host.settings.classifier);

			const lifetime = cancel
				? AbortSignal.any([signal, cancel])
				: signal;

			if (!selection || lifetime.aborted || host.session() !== id)
				return;

			const answers = await host.access.classify(
				selection,
				{ state, questions },
				{
					signal: lifetime,
					settings: host.settings.requests(),
					record: host.chat.side.recorder('classifier', id),
				},
			);

			if (!lifetime.aborted && host.session() === id) return answers;
		},
		async models() {
			check();

			try {
				return await configured_models(host.access, check);
			} finally {
				check();
			}
		},
		...session_records(host, signal, check),
	};
}
