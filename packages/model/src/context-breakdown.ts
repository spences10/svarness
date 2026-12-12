// What filled the context of the last request: an estimate for each part,
// scaled so the parts add up to the real input count the provider reported.
import type { Tool } from '@earendil-works/pi-ai';
import { estimateTokens } from '@earendil-works/pi-coding-agent';
import {
	last_compaction,
	last_request,
	model_message,
	summary_text,
	request_context,
	type ChatMessage,
	type ContextBreakdown,
	type ContextPart,
} from '@svarness/core';
import {
	file_block,
	skills_block,
	type AgentContext,
} from './agent-context.ts';
import { prompt_sections, type PromptParts } from './prompt.ts';
import { round_tokens } from './tool-rounds.ts';

// What a reply sent as its system prompt and tools, kept for the breakdown.
export type PromptSnapshot = {
	parts: PromptParts;
	tools: readonly Tool[];
	agent?: AgentContext;
};

// Pi's estimate (characters over four) of a piece of text.
const text_tokens = (text: string) =>
	estimateTokens({ role: 'user', content: text, timestamp: 0 });

// Pi counts an image as a fixed size, whatever it shows.
const image_tokens = () =>
	estimateTokens({
		role: 'user',
		content: [{ type: 'image', data: '', mimeType: 'image/png' }],
		timestamp: 0,
	});

// Tool results are recorded by size, not text: Pi's characters over four.
const bytes_tokens = (bytes: number) => Math.ceil(bytes / 4);

const biggest_results = 3;

// Scales the parts so they add up to `total`, largest first. Parts that
// scale to nothing are dropped. With nothing to scale from they stay as they are.
export function scale_parts(
	parts: readonly ContextPart[],
	total: number,
): ContextPart[] {
	const sum = parts.reduce((n, p) => n + p.tokens, 0);

	if (sum <= 0 || total <= 0) return [...parts];
	const scaled = parts.map((p) => (p.tokens * total) / sum);
	const out = scaled.map(Math.floor);
	let left = total - out.reduce((n, t) => n + t, 0);

	// Hand the rounding left over to the parts that lost the most.
	const order = scaled
		.map((t, i) => ({ i, lost: t - out[i] }))
		.sort((a, b) => b.lost - a.lost || a.i - b.i);

	for (const { i } of order) {
		if (left <= 0) break;
		out[i]++;
		left--;
	}

	return parts
		.flatMap((p, i) =>
			out[i] > 0 ? [{ label: p.label, tokens: out[i] }] : [],
		)
		.sort((a, b) => b.tokens - a.tokens);
}

// The system prompt, project files, skill list and tool definitions.
export function static_parts(
	snapshot: PromptSnapshot,
): ContextPart[] {
	const { parts, tools, agent } = snapshot;

	const skills = agent ? skills_block(agent, parts.tools) : '';

	return [
		...prompt_sections(parts).map((s) => ({
			label: `System prompt · ${s.name}`,
			tokens: text_tokens(s.text),
		})),
		...(agent?.files ?? []).map((file) => ({
			label: `Project file · ${file.path}`,
			tokens: text_tokens(file_block(file)),
		})),
		{ label: 'Skills list', tokens: text_tokens(skills) },
		{
			label: `Tool definitions · ${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}`,
			tokens: tools.length ? text_tokens(JSON.stringify(tools)) : 0,
		},
	];
}

// The last request saw all earlier replies and completed tool rounds,
// but not its own answer. Fall back to telemetry for a text-only record.
export function conversation_parts(
	messages: readonly ChatMessage[],
): ContextPart[] {
	const at = messages.findLastIndex((m) => last_request([m]));

	if (at < 0) return [];
	const turn = messages[at];

	const tools = turn.tool_context
		? []
		: (turn.telemetry?.tools ?? []);

	const earlier = messages.slice(0, at).map(model_message);
	const rounds = round_tokens(messages.slice(0, at + 1));

	const sum = (texts: readonly string[]) =>
		texts.reduce((n, t) => n + text_tokens(t), 0);

	// The text of the earlier messages a role wrote.
	const said = (role: ChatMessage['role']) =>
		earlier.flatMap((m) => (m.role === role ? [m.text] : []));

	const images = earlier.reduce(
		(n, m) => n + (m.images?.filter((i) => !i.omitted).length ?? 0),
		0,
	);

	const results = tools
		.map((t) => ({
			name: t.name,
			tokens: bytes_tokens(t.result_bytes),
		}))
		.concat(rounds.results)
		.sort((a, b) => b.tokens - a.tokens);

	const rest = results.slice(biggest_results);

	return [
		{
			label: 'Your messages',
			tokens: sum(said('user')),
		},
		{
			label: 'Replies',
			tokens:
				rounds.text +
				sum([
					...said('assistant'),
					...(tools.length ? [turn.text] : []),
				]),
		},
		{ label: 'Tool calls', tokens: rounds.calls },
		{ label: 'Thinking in tool rounds', tokens: rounds.thinking },
		{
			label: 'Thinking this turn',
			tokens: tools.length ? sum([turn.thinking?.text ?? '']) : 0,
		},
		{ label: 'Images', tokens: images * image_tokens() },
		...results.slice(0, biggest_results).map((r) => ({
			label: `Tool result · ${r.name}`,
			tokens: r.tokens,
		})),
		{
			label: `Other tool results · ${rest.length}`,
			tokens: rest.reduce((n, r) => n + r.tokens, 0),
		},
	];
}

// The breakdown of the last request, from the prompt it was sent with.
export function build_breakdown(
	snapshot: PromptSnapshot,
	messages: readonly ChatMessage[],
): ContextBreakdown | undefined {
	const request = last_request(messages);

	if (!request) return undefined;
	const used = request_context(request);

	// After a compaction only the summary and the turns from the cut are sent.
	const cut = last_compaction(messages);

	const raw = [
		...static_parts(snapshot),
		...conversation_parts(cut < 0 ? messages : messages.slice(cut)),
		{
			label: 'Compaction summary',
			tokens: cut < 0 ? 0 : text_tokens(summary_text(messages, cut)),
		},
	].filter((p) => p.tokens > 0);

	return {
		used,
		window: request.context_window,
		estimated: raw.reduce((n, p) => n + p.tokens, 0),
		parts: scale_parts(raw, used),
	};
}

// Keeps the prompt of the latest reply, for /context and the usage page.
export function create_context_view() {
	let last: PromptSnapshot | undefined;

	return {
		record(snapshot: PromptSnapshot) {
			last = snapshot;
		},
		breakdown: (messages: readonly ChatMessage[]) =>
			last && build_breakdown(last, messages),
	};
}
