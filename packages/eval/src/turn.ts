import {
	Conversation,
	type ChatModel,
	type ReplyEvent,
} from '@svarness/core';
import {
	create_command_runner,
	create_workspace_tools,
} from '@svarness/local';
import {
	observe_model,
	type ObservabilityStore,
} from '@svarness/observability';
import type { ModelSource } from './run.ts';

export type RequestReply = Extract<ReplyEvent, { type: 'request' }>;

export type TurnOptions = {
	// Tool rounds the turn may make before it is ended.
	rounds: number;
	// Wall-clock limit for the turn.
	timeout_ms: number;
	session_id: string;
	// Where its events go; the workspace label they carry.
	store?: ObservabilityStore;
	workspace_label: string;
};

export type TurnResult = {
	reply: string;
	error?: string;
	requests: RequestReply[];
};

/**
 * The model with the loop's own events recording, and no side requests
 * (suggestions, naming, compaction). An eval turn is given `rounds` tool
 * rounds: a request for more ends it with an error, so a looping model
 * does not run until the time limit.
 */
function recording(
	model: ChatModel,
	requests: RequestReply[],
	rounds: number,
): ChatModel {
	return {
		reply: (input) => {
			let asked = 0;

			return model.reply({
				...input,
				on_event: (event) => {
					if (event.type === 'request') requests.push(event);

					input.on_event(event);

					if (
						event.type === 'request' &&
						event.stop_reason === 'toolUse' &&
						++asked > rounds
					)
						throw new Error(
							'Tool round limit reached for this turn.',
						);
				},
			});
		},
		breakdown: (messages) => model.breakdown?.(messages),
	};
}

/**
 * One svarness turn with no UI: the prompt through the conversation loop,
 * with the workspace tools and the shell in `dir`. A
 * turn that fails is returned with its error, not thrown.
 */
export async function headless_turn(
	dir: string,
	prompt: string,
	source: ModelSource,
	options: TurnOptions,
): Promise<TurnResult> {
	const requests: RequestReply[] = [];
	const tools = await create_workspace_tools(dir);

	const conversation: Conversation = new Conversation({
		model: recording(
			observe_model(
				source.create(tools),
				{ observability: options.store },
				{
					workspace: options.workspace_label,
					session: () => options.session_id,
					messages: () => conversation.messages,
				},
			),
			requests,
			options.rounds,
		),
		writer: tools.writer,
		shell: create_command_runner({ cwd: dir }),
	});

	try {
		const error = await send_with_deadline(
			conversation,
			prompt,
			options.timeout_ms,
		);

		return {
			reply: conversation.messages.at(-1)?.text ?? '',
			requests,
			...(error !== undefined && { error }),
		};
	} finally {
		conversation.dispose();
	}
}

// Conversation treats stop() as a user cancellation, not an error.
// Remember when the deadline called it, then let the turn settle.
export async function send_with_deadline(
	conversation: Conversation,
	prompt: string,
	timeout_ms: number,
) {
	let timeout_error: string | undefined;

	using _timer = setTimeout(() => {
		timeout_error = `Turn timed out after ${timeout_ms} ms.`;
		conversation.stop();
	}, timeout_ms);

	await conversation.send(prompt);

	return timeout_error ?? conversation.error;
}
