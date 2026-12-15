// The shell command port: what the model asks to run, how it ran, and
// the runner on the user's machine.

export type CommandStatus =
	| 'running'
	| 'done'
	| 'failed'
	| 'timed_out'
	| 'stopped'
	// Only in sessions saved while commands were reviewed: nothing sets
	// these now.
	| 'pending'
	| 'declined'
	| 'blocked';

// One shell command or tool output card in a reply.
export type CommandRun = {
	command: string;
	// A shell command submitted in the composer. !! is display-only.
	bang?: '!' | '!!';
	// The folder it runs in; empty for a tool call.
	cwd: string;
	// For tools, command is a label, not a shell command.
	tool?: string;
	// Codemode source for display only, never included in the label.
	script?: string;
	status: CommandStatus;
	// Absent until it ends; null when a signal ended it. A saved tool call
	// has 0 when it worked and 1 when it reported an error.
	exit_code?: number | null;
	// Shell output tail or the tool result.
	output: string;
	started_at?: number;
	ended_at?: number;
	// Why it could not start.
	error?: string;
};

// What the model asked to run.
export type CommandRequest = {
	command: string;
	timeout_seconds: number;
};

// How a command ended. `output` is the tail the runner kept; `omitted`
// counts the characters dropped before it.
export type CommandResult = {
	exit_code: number | null;
	timed_out: boolean;
	output: string;
	omitted: number;
};

// Runs shell commands on the user's machine.
export type CommandRunner = {
	// The folder commands run in.
	cwd: string;
	run(
		command: string,
		options: {
			timeout_ms: number;
			signal: AbortSignal;
			on_output: (text: string) => void;
		},
	): Promise<CommandResult>;
};

// A command in telemetry: never its output.
export type CommandRecord = {
	command: string;
	status: CommandStatus;
	exit_code: number | null;
	started_at: number;
	ended_at: number;
};
