// Dashboard projection only. The prompt is the redacted first user
// message, never a transcript, a tool result or hidden reasoning.
export type DashboardContext = {
	workspace: string;
	title?: string;
	provider?: string;
	model?: string;
	reasoning?: string;
	prompt?: string;
	system_preview?: string;
	truncated?: boolean;
	// Last successful request or a newer compaction estimate. Time in ms.
	used?: number;
	window?: number;
	percent?: number;
	timestamp?: number;
	estimated?: boolean;
};
