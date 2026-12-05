// Terminal actions; the view never opens the database or evaluates code itself.
export type AppServices = {
	initialTheme: string;
	chooseTheme(name: string): void;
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
};
