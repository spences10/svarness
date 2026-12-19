export type ReportRow = {
	label: string;
	value?: string | number;
	tone?: 'success' | 'warning' | 'danger' | 'muted';
	detail?: string;
	/** Fraction of a total, e.g. this row's share of input tokens. */
	share?: number;
};

export type ReportSection = {
	title?: string;
	text?: string;
	rows?: readonly ReportRow[];
	collapsed?: boolean;
};

export type CommandReport = {
	title: string;
	summary?: string;
	sections: readonly ReportSection[];
	actions?: readonly { command: string; description: string }[];
};
