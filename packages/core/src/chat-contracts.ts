import type { Harness, State } from './contracts';

export type ChatMessage = { role: 'user' | 'assistant'; text: string };
export type ChatReply = { kind: 'answer' } | { kind: 'edit'; instruction: string };
export type ChatModel = {
	reply(messages: readonly ChatMessage[], target: string | undefined, on_text: (delta: string) => void, signal: AbortSignal): Promise<ChatReply>;
};

export type EditTarget = { path: string; command: string; harness: Harness };
export type ConversationState = {
	messages: readonly ChatMessage[];
	phase: 'idle' | 'replying' | 'editing';
	target?: Pick<EditTarget, 'path' | 'command'>;
	edit?: State;
	error?: string;
};
export type Conversation = {
	getState(): ConversationState;
	subscribe(fn: (state: ConversationState) => void): () => void;
	send(text: string): Promise<void>;
	setTarget(target: EditTarget): void;
	approve(after?: string): Promise<void>;
	decline(): void;
	dispose(): void;
};
