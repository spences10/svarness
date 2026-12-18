export type ChangeReport = {
	summary: string;
	details?: string;
	warnings?: readonly string[];
};

export type DiagnosticCounts = {
	files: number;
	found: number;
	clean: number;
	failed: number;
	incomplete: number;
};

export type DiagnosticSections = {
	details?: string;
	warnings: readonly string[];
};
