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
import { skill_read, type AgentContext } from './agent-context.ts';
import { without_images } from './images.ts';
import { create_context_view } from './context-breakdown.ts';
import { bundled_docs_dir } from './docs-tool.ts';
import {
	failed_request,
	finished_request,
	finished_tool,
} from './request-events.ts';
import { reply_parts, system_prompt } from './prompt.ts';
import { offered_tools, run_call } from './tool-dispatch.ts';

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

export type ContextFor = (
	model: Pick<AssistantMessage, 'api' | 'provider'> & { id: string },
) => Context;

// The reply, and the window of the model that gave it when the transport knows it.
export type ModelReply = AssistantMessage & {
	context_window?: number;
};

export type Request = (
	context: ContextFor,
	signal: AbortSignal,
	on_text?: (delta: string) => void,
	on_thinking?: (delta: string) => void,
) => Promise<ModelReply>;

export class ConfigurationError extends Error {}

// Tool rounds before a turn pauses to ask, unless the caller sets it
// (Infinity never pauses).
export const default_rounds = 100;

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

// Earlier messages as Pi messages: their text and images, nothing else.
export function replay(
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

export function bind_model(
	transport: Request,
	tools?: WorkspaceTools,
	// What the app can do, generated from its command registry.
	capabilities?: string,
	docs?: string,
	// Project instructions and skills, read at each reply.
	agent?: () => AgentContext,
): ChatModel {
	// The docs tool goes with the capabilities note that points to it.
	const docs_dir =
		docs ?? (capabilities ? bundled_docs_dir() : undefined);

	const app = { tools: !!tools, capabilities, docs: !!docs_dir };

	const request: Request = async (
		context,
		signal,
		on_text,
		on_thinking,
	) => {
		signal.throwIfAborted();

		const checked = image_checked(context, !!tools?.images?.().block);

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

	const view = create_context_view();

	return {
		breakdown: view.breakdown,
		async reply(input) {
			const { messages, signal, on_event } = input;
			const loaded = agent?.();
			const offered = offered_tools(input, tools, docs_dir);

			const parts = reply_parts(input, app, loaded, tools);

			const prompt = system_prompt(parts);
			view.record({ parts, tools: offered, agent: loaded });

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

					const { result, masked } = await run_call(
						call,
						input,
						on_tool,
						tools,
						docs_dir,
					);

					on_event(finished_tool(call, started_at, result, masked));

					// Reading a listed SKILL.md is how a skill loads; show it.
					const skill =
						!result.isError && loaded && skill_read(call, loaded);

					if (skill) on_event({ type: 'skill', name: skill });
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
