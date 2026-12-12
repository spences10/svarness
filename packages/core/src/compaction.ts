// Compaction: the turns before a cut reach the model as a summary it wrote.
// The messages stay for display and history; only what is sent changes.
import { args_text, transcript_text } from './transcript.ts';
import type {
	ChatMessage,
	ChatModel,
	SideRecorder,
} from './contracts.ts';
import { context_meter, last_request } from './context-meter.ts';
import { loaded_skills } from './markers.ts';
import type { SideRequests } from './side-requests.ts';
import { build_turns } from './turns.ts';

// What replaced the turns before a message when the conversation was
// compacted. The model gets summary_text() of it in their place.
export type Compaction = {
	// What the model wrote.
	summary: string;
	// The turns before the message it sits on.
	turns: number;
	// The context before, and an estimate of it after.
	tokens_before: number;
	tokens_after: number;
	created_at: number;
	// Kept beside the summary, whatever it says: files the summarised turns
	// edited, skills they read, and the widgets pinned at the time.
	files: string[];
	skills: string[];
	widgets: string[];
	// What /compact asked the summary to focus on.
	focus?: string;
};

// When to compact by itself. A size left absent is Pi's default.
export type CompactionSettings = {
	enabled: boolean;
	// Compact once fewer than this many tokens of the window are left.
	reserve_tokens?: number;
	// Recent tokens kept as they are, at least the latest turn.
	keep_recent_tokens?: number;
};

// Where to cut: the turns from `from` up to `at` are summarised, together
// with the summary at `from` if there is one. `at` is a user message.
export type CompactionPlan = {
	from: number;
	at: number;
	tokens_before: number;
	// What the summarised messages, and the summary they replace, add up to.
	tokens_removed: number;
};

export type CompactionPlanInput = {
	messages: readonly ChatMessage[];
	settings: CompactionSettings;
	// How full the context is now and the window, when known.
	used?: number;
	window?: number;
	// Asked for with /compact: plan whether or not the context is full.
	force: boolean;
};

export type SummarizeInput = {
	messages: readonly ChatMessage[];
	// The summary these messages follow, to update instead of starting over.
	previous?: string;
	focus?: string;
	signal: AbortSignal;
	record?: SideRecorder;
};

// The message carrying the latest compaction, or -1.
export const last_compaction = (messages: readonly ChatMessage[]) =>
	messages.findLastIndex((m) => m.compaction);

// Files the summary was told were edited whose latest change before `at`
// an undo has since reverted.
function reverted_since(
	messages: readonly ChatMessage[],
	at: number,
	files: readonly string[],
) {
	const latest = new Map<string, string>();

	for (const change of messages
		.slice(0, at)
		.flatMap((m) => m.changes ?? []))
		latest.set(change.path, change.status);

	return files.filter((path) => latest.get(path) === 'reverted');
}

const listed = (label: string, items: readonly string[]) =>
	items.length ? [`${label}: ${items.join(', ')}`] : [];

// What the model gets in place of the turns before the compaction at `at`.
export function summary_text(
	messages: readonly ChatMessage[],
	at: number,
): string {
	const c = messages[at].compaction!;

	return [
		`The conversation before this point was compacted. Summary of the ${c.turns} earlier ${c.turns === 1 ? 'turn' : 'turns'}:`,
		`<summary>\n${c.summary.trim()}\n</summary>`,
		...listed('Files edited in those turns', c.files),
		...listed(
			'Changes the user reverted since',
			reverted_since(messages, at, c.files),
		),
		...listed('Skills read', c.skills),
		...listed('Pinned widgets (read_widget reads them)', c.widgets),
	].join('\n\n');
}

// What the model is sent: everything when nothing was compacted, otherwise
// the summary as a user message and the messages from the cut on.
export function sent_messages(
	messages: readonly ChatMessage[],
): ChatMessage[] {
	const at = last_compaction(messages);

	if (at < 0) return messages.map(model_message);

	return [
		{ role: 'user', text: summary_text(messages, at) },
		...messages.slice(at).map(model_message),
	];
}

// The rounds already contain the assistant's earlier paragraphs. Replay
// only the tail as text, still including current receipts (e.g. /undo).
export function model_message(message: ChatMessage): ChatMessage {
	const { role, images, compaction, tool_context } = message;

	const text = tool_context
		? message.text.slice(tool_context.text_end).replace(/^\n\n/, '')
		: message.text;

	return {
		role,
		text: transcript_text({ ...message, text }),
		...(tool_context && { tool_context }),
		...(images?.length && { images }),
		...(compaction && { compaction }),
	};
}

// Where to compact now, or undefined when it is not due (unless forced) or
// nothing older than the kept turns is left.
export function plan_compaction(
	messages: readonly ChatMessage[],
	model: ChatModel,
	{
		settings = { enabled: false },
		force,
	}: { settings?: CompactionSettings; force: boolean },
): CompactionPlan | undefined {
	// Asked for by name, so say why nothing happens.
	if (force && !(model.plan_compaction && model.summarize))
		throw new Error('This model cannot compact the conversation.');
	const meter = context_meter(messages);

	return model.plan_compaction?.({
		messages: messages.map(model_message),
		settings,
		used: meter?.used,
		window: meter?.window,
		force,
	});
}

export type CompactRun = {
	messages: readonly ChatMessage[];
	plan: CompactionPlan;
	side: Pick<SideRequests, 'summarize'>;
	focus?: string;
	// The widgets pinned now, as the summary should list them.
	pinned: readonly {
		id: number;
		source: string;
		args: Record<string, string>;
	}[];
	signal: AbortSignal;
};

// Asks for the summary and builds the compaction to put on message `plan.at`.
// Throws when the request fails.
export async function write_compaction({
	messages,
	plan,
	side,
	focus,
	pinned,
	signal,
}: CompactRun): Promise<Compaction> {
	const before = messages.slice(0, plan.at);
	const turns = build_turns(before);

	const { summary, tokens } = await side.summarize({
		messages: before.slice(plan.from).map(model_message),
		previous: messages[plan.from]?.compaction?.summary,
		focus,
		signal,
	});

	return {
		summary,
		turns: turns.length,
		tokens_before: plan.tokens_before,
		tokens_after: Math.max(
			0,
			plan.tokens_before - plan.tokens_removed + tokens,
		),
		created_at: Date.now(),
		files: [...new Set(turns.flatMap((t) => t.files))],
		skills: loaded_skills(before),
		widgets: pinned.map((w) =>
			[`#${w.id} ${w.source}`, args_text(w.args)]
				.filter(Boolean)
				.join(' '),
		),
		...(focus && { focus }),
	};
}

// Drop the live payloads only once their summary has succeeded.
export function apply_compaction(
	messages: ChatMessage[],
	{ from, at }: CompactionPlan,
	compaction: Compaction,
) {
	messages[at].compaction = compaction;

	for (let i = from; i < at; i++) delete messages[i].tool_context;
}

// True once for each request that finished: automatic compaction is
// considered once after a turn, not again until the next request.
export function once_per_request() {
	let checked = '';

	return (
		messages: readonly ChatMessage[],
		settings?: CompactionSettings,
	) => {
		const request = last_request(messages);

		// Two requests can end in the same millisecond, not at one length.
		const key = request
			? `${messages.length}:${request.ended_at}`
			: '';

		if (!settings?.enabled || !key || key === checked) return false;
		checked = key;

		return true;
	};
}
