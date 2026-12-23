import type {
	ChatMessage,
	ChatModel,
	Compaction,
	CompactionPlan,
	CompactionSettings,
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
	}: { settings?: CompactionSettings; force: boolean },
): CompactionPlan | undefined {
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
		widgets: pinned.map((w) => `#${w.id} ${widget_label(w)}`),
		...(focus && { focus }),
	};
}

export function apply_compaction(
	messages: ChatMessage[],
	{ from, at }: CompactionPlan,
	compaction: Compaction,
) {
	messages[at].compaction = compaction;

	for (let i = from; i < at; i++) delete messages[i].tool_context;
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
