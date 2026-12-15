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
	SteerMessage,
	TurnAudio,
	WorkspaceTools,
} from '@svarness/domain';
import { read_receipt, type AgentContext } from './agent-context.ts';
import { create_context_view } from './context-breakdown.ts';
import { without_images } from './images.ts';
import { reply_parts, system_prompt } from './prompt.ts';
import {
	failed_request,
	finished_request,
	finished_tool,
} from './request-events.ts';
import { tool_messages, type RoundMessage } from './tool-rounds.ts';
import { offered_tools, run_call } from './tools/dispatch.ts';
import { bundled_docs_dir } from './tools/docs.ts';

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

// Pi requires usage even for a transcript-only reply.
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

export type ContextFor = (
	model: Pick<AssistantMessage, 'api' | 'provider'> & { id: string },
) => Context;

// The reply, and the window of the model that gave it when the transport knows it.
export type ModelReply = AssistantMessage & {
	context_window?: number;
};

export type RequestAudio = TurnAudio & { user: number };

// Steering appends more user messages. Keep the note on its original
// user message, never the last message of a later hop.
function request_audio(
	messages: readonly ChatMessage[],
	note: TurnAudio,
) {
	const user = messages.filter((m) => m.role === 'user').length - 1;

	return { ...note, user };
}

export type Request = (
	context: ContextFor,
	signal: AbortSignal,
	on_text?: (delta: string) => void,
	on_thinking?: (delta: string) => void,
	audio?: RequestAudio,
) => Promise<ModelReply>;

export class ConfigurationError extends Error {}

// Tool calls in one model response.
const max_calls_per_response = 64;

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

const steering_message = (m: SteerMessage): Message => ({
	role: 'user',
	content: user_content(m.text, m.images ?? []),
	timestamp: Date.now(),
});

// Keep the original model and signatures on tool rounds so Pi can
// transform them when the user switches models.
export function replay_message(
	message: ChatMessage,
	{ api, provider, id }: Parameters<ContextFor>[0],
): Message[] {
	const { role, text, images } = message;
	const timestamp = Date.now();

	if (role === 'user') {
		const content = images?.length
			? user_content(text, images)
			: text;

		return [{ role, content, timestamp }];
	}

	const messages: Message[] = [...tool_messages(message)];

	if (text || !messages.length)
		messages.push({
			role,
			content: [{ type: 'text', text }],
			api,
			provider,
			model: id,
			usage: empty_usage,
			stopReason: 'stop',
			timestamp,
		});

	return messages;
}

export const replay = (
	messages: readonly ChatMessage[],
	model: Parameters<ContextFor>[0],
) => messages.flatMap((message) => replay_message(message, model));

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

// The context, with images left out while they are blocked. A model that
// lists its input types without images cannot take attachments; blocked
// images count as none, since they are not sent.
function image_checked(
	context: ContextFor,
	block: boolean,
): ContextFor {
	return (model) => {
		const built = block
			? without_images(context(model))
			: context(model);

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
}

// Text and thinking from separate hops stay in separate paragraphs.
function reply_streams(
	on_event: Parameters<ChatModel['reply']>[0]['on_event'],
) {
	return {
		text: paragraphs((delta) => on_event({ type: 'text', delta })),
		thinking: paragraphs((delta) =>
			on_event({ type: 'thinking', delta }),
		),
	};
}

// The app's command summary, fixed or read once per reply after extensions load.
export type ModelCapabilities = string | (() => string);

export function bind_model(
	transport: Request,
	tools?: WorkspaceTools,
	summary?: ModelCapabilities,
	docs?: string,
	// Project instructions and skills, read at each reply.
	agent?: () => AgentContext,
): ChatModel {
	const request: Request = async (context, signal, ...stream) => {
		signal.throwIfAborted();

		const checked = image_checked(context, !!tools?.images?.().block);

		try {
			const reply = await transport(checked, signal, ...stream);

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

	const view = create_context_view();
	const bundled = summary && bundled_docs_dir();

	return {
		breakdown: view.breakdown,
		async reply(input) {
			const { messages, signal, on_event } = input;
			const loaded = agent?.();

			const capabilities =
				typeof summary === 'function' ? summary() : summary;

			const docs_dir = docs ?? (capabilities ? bundled : undefined);
			const offered = offered_tools(input, tools, docs_dir);

			const app = { tools: !!tools, capabilities, docs: !!docs_dir };
			const parts = reply_parts(input, app, loaded);

			const prompt = system_prompt(parts);
			input.on_prompt?.(prompt);
			view.record({ parts, tools: offered, agent: loaded });

			const hops: Message[] = [];
			const ids = new Set<string>();
			// Reuse the exact prefix across hops.
			let base: Message[] | undefined;

			const audio =
				input.audio && request_audio(messages, input.audio);

			const { text, thinking } = reply_streams(on_event);

			for (;;) {
				const started_at = Date.now();
				let reply: ModelReply;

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
						audio,
					);
				} catch (error) {
					on_event(failed_request(started_at, signal.aborted));
					throw error;
				}

				on_event(finished_request(reply, started_at));

				const calls = reply.content.filter(
					(block) => block.type === 'toolCall',
				);

				if (reply.stopReason === 'stop' && calls.length === 0) return;

				if (reply.stopReason !== 'toolUse' || !calls.length)
					throw new Error('Incomplete chat reply.');

				check_calls(calls, ids);

				const round: RoundMessage[] = [reply];

				for (const call of calls) {
					signal.throwIfAborted();
					const started_at = Date.now();

					const on_tool = (name: string) =>
						on_event({ type: 'tool_start', call_id: call.id, name });

					const { result } = await run_call(
						call,
						input,
						on_tool,
						tools,
						docs_dir,
					);

					on_event(finished_tool(call, started_at, result));

					const receipt = read_receipt(call, result.isError, loaded);

					if (receipt) on_event(receipt);
					round.push(result);
				}

				hops.push(...round);
				input.on_round?.(round);

				// Messages the user sent meanwhile join before the next request.
				for (const m of input.steer?.() ?? [])
					hops.push(steering_message(m));
				text.next();
				thinking.next();
			}
		},
	};
}
