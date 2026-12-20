/** Public, standalone API of the CLI's eval.js module. */
export type SavedCase = {
	name: string;
	dir: string;
	turn: number;
	commit: string;
	files: number;
	patch: boolean;
	commands: number;
	compacted: boolean;
	images: number;
	excluded: number;
	untracked: string[];
	outside: string[];
	check: boolean;
};

export type Evaluation = {
	case_name_pattern: string;
	valid_model(id: string): boolean;
	cases_folder(workspace: string): string;
	project_advice(workspace: string, name?: string): Promise<string>;
	save(
		workspace: string,
		handle: { readonly turn: number },
		name: string,
		argv: string[] | undefined,
		signal: AbortSignal,
	): Promise<SavedCase>;
	/** The caller is responsible for workspace trust before execution. */
	run(
		workspace: string,
		command: 'run' | 'verify',
		args: string[],
		signal: AbortSignal,
	): Promise<string>;
};

export declare const evaluation: Evaluation;
