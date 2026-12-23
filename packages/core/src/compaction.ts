import type {
	ChatMessage,
	ChatModel,
	Compaction,
	CompactionPlan,
	CompactionSettings,
	ReplyInput,
} from '@svarness/domain';
import { context_meter, last_request } from '@svarness/rules';
import { brief_reports } from './change/report.ts';
import { loaded_skills } from './markers.ts';
import type { SideRequests } from './side-requests.ts';
import { transcript_text, widget_label } from './transcript.ts';
import { build_turns } from './turns.ts';

export const last_compaction = (messages: readonly ChatMessage[]) =>
	messages.findLastIndex((m) => m.compaction);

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

export function summary_text(
	messages: readonly ChatMessage[],
	at: number,
): string {
	const c = messages[at].compaction!;
	const turns = `the ${c.turns} earlier ${c.turns === 1 ? 'turn' : 'turns'}`;

	const covered = [
		(c.turns || !c.split) && turns,
		c.split &&
			'the first tool calls for the next message, which are left out below',
	]
		.filter(Boolean)
		.join(' and ');

	return [
		`The conversation before this point was compacted. Summary of ${covered}:`,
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

const resume_hint =
	'[This message arrived mid-task. Continue the unfinished work from where you left off, incorporating the update. Follow any change of direction or request to stop.]';

export function model_message(message: ChatMessage): ChatMessage {
	const { role, images, compaction, tool_context } = message;

	const text_end = tool_context?.text_end ?? 0;
	const replayed = message.text.slice(0, text_end);

	const own = tool_context
		? message.text.slice(text_end).replace(/^\n\n/, '')
		: message.text;

	const text =
		message.skill?.prompt ??
		transcript_text(
			{
				...message,
				text: role === 'assistant' ? brief_reports(own) : own,
			},
			replayed,
		);

	return {
		role,
		text: message.redirected ? `${text}\n\n${resume_hint}` : text,
		...(tool_context && { tool_context }),
		...(images?.length && { images }),
		...(compaction && { compaction }),
	};
}

export function plan_compaction(
	messages: readonly ChatMessage[],
	model: ChatModel,
	{
		settings = { enabled: false },
		force,
		added = 0,
	}: {
		settings?: CompactionSettings;
		force: boolean;
		added?: number;
	},
): CompactionPlan | undefined {
	if (force && !(model.plan_compaction && model.summarize))
		throw new Error('This model cannot compact the conversation.');
	const meter = context_meter(messages);

	return model.plan_compaction?.({
		messages: messages.map(model_message),
		settings,
		used: meter && meter.used + added,
		window: meter?.window,
		force,
	});
}

export type CompactRun = {
	messages: readonly ChatMessage[];
	plan: CompactionPlan;
	side: Pick<SideRequests, 'summarize'>;
	focus?: string;
	pinned: readonly {
		id: number;
		source: string;
		args: Record<string, string>;
	}[];
	signal: AbortSignal;
};

export async function write_compaction({
	messages,
	plan,
	side,
	focus,
	pinned,
	signal,
}: CompactRun): Promise<Compaction> {
	const { at, split } = plan;
	const before = messages.slice(0, at);
	const turns = build_turns(before);
	const covered = split ? messages.slice(0, split.reply + 1) : before;
	const reply = split && messages[split.reply];

	const cut_turn = reply?.tool_context
		? [
				...messages.slice(at, split!.reply),
				{
					role: reply.role,
					text: '',
					tool_context: {
						messages: reply.tool_context.messages.slice(
							0,
							split!.messages,
						),
						text_end: 0,
					},
				},
			]
		: [];

	const { summary, tokens } = await side.summarize({
		messages: [...before.slice(plan.from), ...cut_turn].map(
			model_message,
		),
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
		files: [...new Set(build_turns(covered).flatMap((t) => t.files))],
		skills: loaded_skills(covered),
		widgets: pinned.map((w) => `#${w.id} ${widget_label(w)}`),
		...(split && { split: true }),
		...(focus && { focus }),
	};
}

export function apply_compaction(
	messages: ChatMessage[],
	{ from, at, split }: CompactionPlan,
	compaction: Compaction,
) {
	messages[at].compaction = compaction;

	for (let i = from; i < at; i++) delete messages[i].tool_context;
	const reply = split && messages[split.reply];

	if (!reply?.tool_context) return;

	reply.tool_context = {
		...reply.tool_context,
		messages: reply.tool_context.messages.slice(split!.messages),
	};

	// Image reads point at their result by position.
	for (const read of reply.reads ?? [])
		if ('result' in read) read.result -= split!.messages;
}

export function once_per_request() {
	let checked = '';

	return (
		messages: readonly ChatMessage[],
		settings?: CompactionSettings,
	) => {
		const request = last_request(messages);

		const key = request
			? `${messages.length}:${request.ended_at}`
			: '';

		if (!settings?.enabled || !key || key === checked) return false;
		checked = key;

		return true;
	};
}

/** Compacts inside a turn, before its next request, as Pi does. */
export function turn_compactor(
	due: (added?: number) => CompactionPlan | undefined,
	compact: (plan: CompactionPlan) => Promise<readonly ChatMessage[]>,
	signal: AbortSignal,
): NonNullable<ReplyInput['compact']> {
	let just_compacted = false;
	let stopped = false;

	return async (added) => {
		const overflow = added === undefined;

		if (stopped && !overflow) return undefined;
		const plan = due(added);
		const again = just_compacted;
		just_compacted = false;

		if (!plan) return undefined;

		// Still over the threshold: what is kept is too big for another
		// summary to help. Go on until a request does not fit.
		if (again && !overflow) {
			stopped = true;

			return undefined;
		}

		try {
			const messages = await compact(plan);
			just_compacted = true;

			return messages;
		} catch {
			signal.throwIfAborted();
			stopped = true;

			return undefined;
		}
	};
}
