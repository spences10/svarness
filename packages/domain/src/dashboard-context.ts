export type DashboardContext = {
	workspace: string;
	title?: string;
	provider?: string;
	model?: string;
	reasoning?: string;
	prompt?: string;
	system_preview?: string;
	truncated?: boolean;
	used?: number;
	window?: number;
	percent?: number;
	timestamp?: number;
	estimated?: boolean;
};
