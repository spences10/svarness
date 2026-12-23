import type { ChatMessage, SideRecorder } from './contracts.ts';

export type Compaction = {
	summary: string;
	turns: number;
	tokens_before: number;
	tokens_after: number;
	created_at: number;
	files: string[];
	skills: string[];
	widgets: string[];
	/** Also covers the first tool rounds of the reply after it. */
	split?: boolean;
	focus?: string;
};

export type CompactionSettings = {
	enabled: boolean;
	reserve_tokens?: number;
	keep_recent_tokens?: number;
};

export type CompactionPlan = {
	from: number;
	at: number;
	tokens_before: number;
	tokens_removed: number;
	/** The reply cut inside, and how many of its tool messages go. */
	split?: { reply: number; messages: number };
};

export type CompactionPlanInput = {
	messages: readonly ChatMessage[];
	settings: CompactionSettings;
	used?: number;
	window?: number;
	force: boolean;
};

export type SummarizeInput = {
	messages: readonly ChatMessage[];
	previous?: string;
	focus?: string;
	signal: AbortSignal;
	record?: SideRecorder;
};
