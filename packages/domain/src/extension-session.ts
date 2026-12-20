import type { ExtensionJsonObject } from './harness-api.js';
import type { UsageTotals } from './usage.js';

type SessionEvent = {
	readonly id: string;
	readonly workspace: string;
	readonly signal: AbortSignal;
};

export type ExtensionSessionStart = SessionEvent & {
	readonly reason: 'new' | 'resume' | 'branch';
};

export type ExtensionSessionEnd = SessionEvent & {
	readonly reason: 'switch' | 'dispose';
};

export type ExtensionSessionHandler<T> = (
	event: T,
) => void | Promise<void>;

/** A local export handle. It contains no readable prompt or file contents. */
export type ExtensionTurnExport = { readonly turn: number };

export type ExtensionSession = {
	id(): string | undefined;
	call_tool(
		name: string,
		input?: ExtensionJsonObject,
	): Promise<string>;
	usage(): Readonly<UsageTotals>;
	history(): readonly { role: 'user' | 'assistant'; text: string }[];
	model(): { provider?: string; model?: string; thinking?: string };
	models(): Promise<
		readonly {
			readonly provider: string;
			readonly id: string;
			readonly name: string;
			readonly thinking: readonly string[];
			readonly context_window?: number;
		}[]
	>;
	agents?: {
		list(): readonly {
			name: string;
			status: string;
			latest_status?: string;
		}[];
		spawn(input: {
			name: string;
			task: string;
			model?: string;
			thinking?: string;
			workspace?: string;
			tools?: readonly string[];
		}): Promise<string>;
		send(to: string, message: string): Promise<string>;
		wait(
			names?: readonly string[],
			timeout_seconds?: number,
		): Promise<string>;
		stop(name: string): Promise<string>;
		read(id: string): Promise<string>;
	};
	peers?: {
		list(): Promise<string>;
		send(to: string, text: string): Promise<string>;
		inbox(): Promise<string>;
	};
	workflow?: {
		advice(case_name?: string): Promise<string>;
		replay(
			input: {
				action: 'inspect' | 'verify' | 'preview';
			} & ExtensionJsonObject,
		): Promise<string>;
	};
};
