// The shell command port: what the model asks to run, how it ran, and
// the runner on the user's machine.

export type CommandStatus =
	| 'pending'
	| 'running'
	| 'done'
	| 'declined'
	// A coding rule stopped it (`blocked` below); `error` says which.
	| 'blocked'
	| 'failed'
	| 'timed_out'
	| 'stopped';

// One shell command the model ran (or asked to run) during a reply.
export type CommandRun = {
	command: string;
	// The folder it runs in; empty for a tool call.
	cwd: string;
	// The extension tool being called, when this is a tool call and not a
	// shell command: `command` is then its name and arguments.
	tool?: string;
	status: CommandStatus;
	// Why it waits for review. Absent when it ran without one.
	reason?: string;
	// When it began waiting for review (ms since the epoch).
	asked_at?: number;
	// Absent until it ends; null when a signal ended it. A tool call has 0
	// when it worked and 1 when it reported an error.
	exit_code?: number | null;
	// The last 16 KB of stdout and stderr, as they arrived.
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
	// True if the command may skip the Always review rule: a plain
	// command on the user's allowlist.
	allowlisted(command: string): boolean;
	// Why the command is reviewed in every edit mode, such as naming a
	// guardrails policy file; nothing when it follows the edit mode.
	always_review?(command: string): string | undefined;
	// Why a coding rule stops the command; nothing when none does.
	blocked?(command: string): string | undefined;
	// Why the command may destroy work Git cannot restore, naming the
	// rule that matched; nothing when none does. Absent: never.
	destructive?(command: string): Promise<string | undefined>;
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
