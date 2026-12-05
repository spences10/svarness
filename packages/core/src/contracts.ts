// Ports and messages shared by the conversation and its adapters.

export type CheckResult = {
	command: string;
	exitCode: number | null;
	output: string;
};

export type ChangeStatus =
	| 'pending'
	| 'applying'
	| 'applied'
	| 'declined'
	| 'stale'
	| 'failed';

// One file write made (or proposed) during an assistant turn.
export type FileChange = {
	path: string;
	// null when the file did not exist.
	before: string | null;
	after: string;
	status: ChangeStatus;
	error?: string;
};

export type ChatMessage = {
	role: 'user' | 'assistant';
	text: string;
	// Live-session detail. Persistence and model replay use transcript_text().
	changes?: FileChange[];
	check?: CheckResult;
};

export type ChangeRequest =
	| { path: string; contents: string }
	| { path: string; old_text: string; new_text: string };

export type WorkspaceTools = {
	read(path: string, signal: AbortSignal): Promise<string>;
	list(path: string, signal: AbortSignal): Promise<string>;
	codemode(code: string, signal: AbortSignal): Promise<string>;
};

export type WorkspaceWriter = {
	// Current text, or null if the file does not exist.
	snapshot(path: string, signal: AbortSignal): Promise<string | null>;
	// Writes only if the file still matches `before` (null: still absent).
	write(
		path: string,
		before: string | null,
		after: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
};

export type ReplyInput = {
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	on_text: (delta: string) => void;
	on_tool?: (name: string) => void;
	// Resolves to the result text the model sees. Absent: no write tools.
	on_change?: (request: ChangeRequest) => Promise<string>;
};

export type ChatModel = {
	reply(input: ReplyInput): Promise<void>;
};

export type Checker = (
	argv: readonly string[],
	signal: AbortSignal,
) => Promise<CheckResult>;

// auto: writes apply immediately. ask: each write waits for approve/decline.
export type Mode = 'auto' | 'ask';
