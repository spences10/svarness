import type { ChatMessage, SideRecorder } from './contracts.ts';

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

// Absent sizes use the model layer's compaction defaults.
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
