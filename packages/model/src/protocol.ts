import type {
	AssistantMessage,
	AssistantMessageEvent,
	Context,
	ImageContent,
	Message,
	TextContent,
	ToolCall,
} from '@earendil-works/pi-ai';
import type {
	ChatMessage,
	ChatModel,
	ImageAttachment,
	WorkspaceTools,
} from '@svarness/core';
import { bundled_docs_dir } from './docs-tool';
import { system_prompt } from './prompt';
import { offered_tools, run_call } from './tool-dispatch';

export async function consume_stream(
	events: AsyncIterable<AssistantMessageEvent>,
	signal: AbortSignal,
	on_text?: (delta: string) => void,
	on_thinking?: (delta: string) => void,
) {
	for await (const event of events) {
		signal.throwIfAborted();

		if (event.type === 'text_delta') on_text?.(event.delta);

		if (event.type === 'thinking_delta') on_thinking?.(event.delta);

		if (event.type === 'done') return event.message;

		if (event.type === 'error') break;
	}

	throw new Error('Incomplete provider stream.');
}

// Replayed assistant turns contain only display text; Pi requires model and usage metadata too.
const empty_usage: AssistantMessage['usage'] = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		total: 0,
	},
};

type ContextFor = (
	model: Pick<AssistantMessage, 'api' | 'provider'> & { id: string },
) => Context;

export type Request = (
	context: ContextFor,
	signal: AbortSignal,
	on_text?: (delta: string) => void,
	on_thinking?: (delta: string) => void,
) => Promise<AssistantMessage>;

export class ConfigurationError extends Error {}

// Tool rounds before a turn pauses to ask, unless the caller sets it.
export const default_rounds = 100;

// Tool calls in one model response.
const max_calls_per_response = 64;

const text_bytes = (
	content: readonly { type: string; text?: string }[],
) =>
	content.reduce(
		(sum, block) =>
			block.type === 'text'
				? sum + Buffer.byteLength(block.text ?? '')
				: sum,
		0,
	);

// Text plus the attached images. An image that was not kept becomes a note.
export function user_content(
	text: string,
	images: readonly ImageAttachment[],
): (TextContent | ImageContent)[] {
	const notes = images.flatMap((i) =>
		i.omitted ? [`[image omitted: ${i.name}]`] : [],
	);

	return [
		{ type: 'text', text: [text, ...notes].join('\n') },
		...images.flatMap((i): ImageContent[] =>
			i.omitted
				? []
				: [{ type: 'image', data: i.data, mimeType: i.mime }],
		),
	];
}

function replay(
	messages: readonly ChatMessage[],
	{ api, provider, id }: Parameters<ContextFor>[0],
): Message[] {
	return messages.map(({ role, text, images }) =>
		role === 'user'
			? {
					role,
					content: images?.length ? user_content(text, images) : text,
					timestamp: Date.now(),
				}
			: {
					role,
					content: [{ type: 'text', text }],
					api,
					provider,
					model: id,
					usage: empty_usage,
					stopReason: 'stop',
					timestamp: Date.now(),
				},
	);
}

// Writes deltas, putting a blank line before the first delta of each
// later hop that follows earlier text.
function paragraphs(write: (delta: string) => void) {
	let wrote = false,
		gap = false;

	return {
		write: (delta: string) => {
			if (!delta) return;

			if (gap) write('\n\n');
			gap = false;
			wrote = true;
			write(delta);
		},
		next: () => {
			gap = wrote;
		},
	};
}

// Throws on too many calls in one response, or a missing or reused id.
function check_calls(calls: readonly ToolCall[], ids: Set<string>) {
	if (calls.length > max_calls_per_response)
		throw new Error('Too many tool calls in one response.');

	for (const { id } of calls) {
		if (typeof id !== 'string' || !id.trim() || ids.has(id))
			throw new Error('Invalid or duplicate tool call ID.');
		ids.add(id);
	}
}

export function bind_model(
	transport: Request,
	tools?: WorkspaceTools,
	// What the app can do, generated from its command registry.
	capabilities?: string,
	docs?: string,
): ChatModel {
	// The docs tool goes with the capabilities note that points to it.
	const docs_dir =
		docs ?? (capabilities ? bundled_docs_dir() : undefined);

	const request: Request = async (
		context,
		signal,
		on_text,
		on_thinking,
	) => {
		signal.throwIfAborted();

		// A model that lists its input types without images cannot take attachments.
		const checked: ContextFor = (model) => {
			const built = context(model);
			const input = (model as { input?: unknown }).input;

			if (
				Array.isArray(input) &&
				!input.includes('image') &&
				built.messages.some(
					(m) =>
						m.role === 'user' &&
						Array.isArray(m.content) &&
						m.content.some((c) => c.type === 'image'),
				)
			)
				throw new ConfigurationError(
					'This model does not accept images. Choose another model with /model or remove the image.',
				);

			return built;
		};

		try {
			const reply = await transport(
				checked,
				signal,
				on_text,
				on_thinking,
			);

			signal.throwIfAborted();

			return reply;
		} catch (error) {
			signal.throwIfAborted();

			if (error instanceof ConfigurationError) throw error;
			// Provider, auth and runtime errors may contain credentials or prompt data.
			throw new Error(
				'Model request failed. Check your connection, login or API key, model access and quota.',
			);
		}
	};

	return {
		async reply(input) {
			const { messages, signal, on_event } = input;
			const offered = offered_tools(input, tools, docs_dir);

			const prompt = system_prompt({
				tools: !!tools,
				change: !!input.on_change,
				command: !!input.on_command,
				context: !!input.context,
				widgets: !!input.widgets,
				views: !!input.views,
				capabilities,
				docs: !!docs_dir,
			});

			const hops: Message[] = [];
			const ids = new Set<string>();
			// Reuse the exact prefix across hops, but never carry private tool data into a later turn.
			let base: Message[] | undefined;

			// Text and thinking from separate hops stay in separate paragraphs.
			const text = paragraphs((delta) =>
				on_event({ type: 'text', delta }),
			);

			const thinking = paragraphs((delta) =>
				on_event({ type: 'thinking', delta }),
			);

			const rounds = input.max_rounds ?? default_rounds;
			let limit = rounds;

			for (let round = 0; ; round++) {
				const started_at = Date.now();
				let reply: AssistantMessage;

				try {
					reply = await request(
						(model) => ({
							systemPrompt: prompt,
							tools: offered.length ? offered : undefined,
							messages: [
								...(base ??= replay(messages, model)),
								...hops,
							],
						}),
						signal,
						text.write,
						thinking.write,
					);
				} catch (error) {
					on_event({
						type: 'request',
						started_at,
						ended_at: Date.now(),
						input_tokens: 0,
						output_tokens: 0,
						cache_read_tokens: 0,
						cache_write_tokens: 0,
						cost_usd: 0,
						error: signal.aborted
							? 'Request stopped.'
							: 'Request failed.',
					});
					throw error;
				}

				on_event({
					type: 'request',
					provider: reply.provider,
					model: reply.model,
					started_at,
					ended_at: Date.now(),
					stop_reason: reply.stopReason,
					input_tokens: reply.usage?.input ?? 0,
					output_tokens: reply.usage?.output ?? 0,
					cache_read_tokens: reply.usage?.cacheRead ?? 0,
					cache_write_tokens: reply.usage?.cacheWrite ?? 0,
					cost_usd: reply.usage?.cost?.total ?? 0,
				});

				const calls = reply.content.filter(
					(block) => block.type === 'toolCall',
				);

				if (reply.stopReason === 'stop' && calls.length === 0) return;

				if (reply.stopReason !== 'toolUse' || !calls.length)
					throw new Error('Incomplete chat reply.');

				check_calls(calls, ids);

				// At the limit the turn pauses until the user continues or stops it.
				if (round >= limit) {
					if (!(await input.on_round_limit?.())) {
						signal.throwIfAborted();
						throw new Error(
							'Tool round limit reached for this turn.',
						);
					}

					limit = round + rounds;
				}

				hops.push(reply);

				for (const call of calls) {
					signal.throwIfAborted();
					const started_at = Date.now();

					const on_tool = (name: string) =>
						on_event({ type: 'tool_start', call_id: call.id, name });

					const result = await run_call(
						call,
						input,
						on_tool,
						tools,
						docs_dir,
					);

					on_event({
						type: 'tool_end',
						call_id: call.id,
						name: call.name,
						started_at,
						ended_at: Date.now(),
						is_error: result.isError,
						result_bytes: text_bytes(result.content),
					});
					hops.push(result);
				}

				// Messages the user sent meanwhile join before the next request.
				for (const m of input.steer?.() ?? [])
					hops.push({
						role: 'user',
						content: user_content(m.text, m.images ?? []),
						timestamp: Date.now(),
					});
				text.next();
				thinking.next();
			}
		},
	};
}
