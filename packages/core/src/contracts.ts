// Ports and messages shared by the workflow and its adapters. No runtime dependencies.
export type Proposal = {
	kind?: 'create';
	path: string;
	before: string;
	after: string;
	summary: string;
};

export type CheckResult = {
	command: string;
	exitCode: number | null;
	output: string;
};

export type State =
	| { phase: 'idle' }
	| { phase: 'planning'; path: string }
	| { phase: 'review'; proposal: Proposal }
	| { phase: 'applying'; proposal: Proposal }
	| { phase: 'created'; proposal: Proposal }
	| { phase: 'checking'; proposal: Proposal }
	| { phase: 'checked'; proposal: Proposal; result: CheckResult }
	| { phase: 'declined'; proposal: Proposal }
	| { phase: 'stale'; proposal: Proposal }
	| { phase: 'error'; message: string; applied: boolean };

export type Model = {
	propose(
		input: { path: string; before: string; instruction: string },
		signal: AbortSignal,
	): Promise<{ after: string; summary: string }>;
};

export type Workspace = {
	read(path: string): Promise<string>;
	apply(proposal: Proposal): Promise<'applied' | 'stale'>;
	check(signal?: AbortSignal): Promise<CheckResult>;
};

export type Harness = {
	getState(): State;
	subscribe(fn: (state: State) => void): () => void;
	start(path: string, instruction: string): Promise<void>;
	approve(after?: string): Promise<void>;
	decline(): void;
	dispose(): void;
};
