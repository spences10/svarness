// Terminal actions; the view never opens the database or evaluates code itself.
export type AppServices = {
	listSessions(query?: string): readonly {
		id: string;
		title: string;
		updated: number;
	}[];
	resumeSession(id: string): void;
	newSession(): void;
	listFiles(
		directory: string,
	): Promise<{ entries: string[]; omitted: boolean }>;
	runCode(code: string): Promise<string>;
	usage(scope: 'session' | 'workspace'): {
		totals: {
			turns: number;
			requests: number;
			tools: number;
			tool_errors: number;
			input_tokens: number;
			output_tokens: number;
			cache_read_tokens: number;
			cost_usd: number;
			duration_ms: number;
		};
		tools: {
			name: string;
			calls: number;
			errors: number;
			avg_ms: number;
		}[];
	};
};
