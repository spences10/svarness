import { Conversation } from '@svarness/core';
import type { ChatModel, ReplyEvent } from '@svarness/domain';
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

const total = (
	requests: readonly RequestReply[],
	field: (request: RequestReply) => number,
) => requests.reduce((sum, request) => sum + field(request), 0);

/** What a turn's model requests used and cost. */
export const request_totals = (
	requests: readonly RequestReply[],
) => ({
	rounds: requests.length,
	input_tokens: total(requests, (r) => r.input_tokens),
	output_tokens: total(requests, (r) => r.output_tokens),
	cache_read_tokens: total(requests, (r) => r.cache_read_tokens),
	cache_write_tokens: total(requests, (r) => r.cache_write_tokens),
	cost_usd: total(requests, (r) => r.cost_usd),
});

export type TurnOptions = {
	signal?: AbortSignal;
	notice?: (text: string) => void;
	tools?: 'read' | 'edit' | 'full';
	on_round?: (round: readonly unknown[]) => string | undefined;
	// Tool rounds the turn may make before it is ended.
	rounds: number;
	// Wall-clock limit for the turn.
	timeout_ms: number;
	session_id: string;
	ordinal_offset?: number;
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
	{ rounds, on_round, notice = console.error }: TurnOptions,
): ChatModel {
	return {
		reply: (input) => {
			let asked = 0;

			return model.reply({
				...input,
				on_round(round) {
					input.on_round?.(round);

					if (!on_round) return;

					try {
						const saved = on_round(round);

						if (saved) notice(`Saved checkpoint: ${saved}`);
					} catch (error) {
						const message =
							error instanceof Error ? error.message : String(error);

						notice(`Checkpoint not saved: ${message}`);
					}
				},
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
	const { signal } = options;
	signal?.throwIfAborted();
	const requests: RequestReply[] = [];
	const tools = await create_workspace_tools(dir);
	signal?.throwIfAborted();

	const conversation: Conversation = new Conversation({
		model: recording(
			observe_model(
				source.create(tools),
				{ observability: options.store },
				{
					workspace: options.workspace_label,
					ordinal_offset: options.ordinal_offset,
					session: () => options.session_id,
					messages: () => conversation.messages,
				},
			),
			requests,
			options,
		),
		writer: options.tools === 'read' ? undefined : tools.writer,
		shell:
			(options.tools ?? 'full') === 'full'
				? create_command_runner({ cwd: dir })
				: undefined,
	});

	let timed_out = false;
	const stop = () => conversation.stop();
	signal?.addEventListener('abort', stop, { once: true });

	const timer = setTimeout(() => {
		timed_out = true;
		stop();
	}, options.timeout_ms);

	try {
		signal?.throwIfAborted();
		await conversation.send(prompt);
		// Conversation handles a stopped reply; the eval must still reject.
		signal?.throwIfAborted();
		const error = timed_out ? 'Turn timed out.' : conversation.error;

		return {
			reply: conversation.messages.at(-1)?.text ?? '',
			requests,
			...(error !== undefined && { error }),
		};
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', stop);
		conversation.dispose();
	}
}
