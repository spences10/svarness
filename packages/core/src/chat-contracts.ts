import type { Harness, State } from './contracts';

export type ChatMessage = {
	role: 'user' | 'assistant';
	text: string;
};
export type ChatReply =
	| { kind: 'answer' }
	| { kind: 'create'; path: string; contents: string }
	| { kind: 'edit'; instruction: string };
export type WorkspaceTools = {
	read(path: string, signal: AbortSignal): Promise<string>;
	list(path: string, signal: AbortSignal): Promise<string>;
	codemode(code: string, signal: AbortSignal): Promise<string>;
};
export type ChatModel = {
	reply(
		messages: readonly ChatMessage[],
		target: string | undefined,
		on_text: (delta: string) => void,
		signal: AbortSignal,
		on_tool?: (name: string) => void,
		can_create?: boolean,
	): Promise<ChatReply>;
};

// Only the review controller receives this writer; it is not a model tool.
export type PrepareCreate = (
	path: string,
	signal: AbortSignal,
) => Promise<
	(
		contents: string,
		signal: AbortSignal,
	) => Promise<'applied' | 'stale'>
>;

export type EditTarget = {
	path: string;
	command: string;
	harness: Harness;
};
export type ConversationState = {
	messages: readonly ChatMessage[];
	phase: 'idle' | 'replying' | 'editing';
	target?: Pick<EditTarget, 'path' | 'command'>;
	edit?: State;
	error?: string;
	activity?: string;
};
export type Conversation = {
	getState(): ConversationState;
	subscribe(fn: (state: ConversationState) => void): () => void;
	send(text: string): Promise<void>;
	setTarget(target: EditTarget): void;
	restore(messages: readonly ChatMessage[]): void;
	approve(after?: string): Promise<void>;
	decline(): void;
	dispose(): void;
};
