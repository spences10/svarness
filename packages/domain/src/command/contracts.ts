import type { ToolOutcome } from '../extra-tools.js';

export type CommandStatus =
	| 'running'
	| 'done'
	| 'failed'
	| 'timed_out'
	| 'stopped'
	| 'pending'
	| 'declined'
	| 'blocked';

export type CommandRun = {
	command: string;
	bang?: '!' | '!!';
	cwd: string;
	tool?: string;
	script?: string;
	status: CommandStatus;
	exit_code?: number | null;
	output: string;
	started_at?: number;
	ended_at?: number;
	error?: string;
};

export type CommandRequest = {
	command: string;
	timeout_seconds?: number;
};

export type CommandOutcome = Pick<CommandRun, 'exit_code'> &
	ToolOutcome & {
		/** The same result before paging, for scripts and the context store. */
		unpaged_text?: string;
	};

export type CommandResult = {
	exit_code: number | null;
	timed_out: boolean;
	output: string;
	omitted: number;
	full_output_path?: string;
	full_output_error?: string;
};

export type CommandRunner = {
	cwd: string;
	run(
		command: string,
		options: {
			timeout_ms?: number;
			signal: AbortSignal;
			on_output: (text: string) => void;
		},
	): Promise<CommandResult>;
};

export type CommandRecord = {
	command: string;
	status: CommandStatus;
	exit_code: number | null;
	started_at: number;
	ended_at: number;
};
