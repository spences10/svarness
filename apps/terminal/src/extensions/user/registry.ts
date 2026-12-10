// What a user's own extension file is given, and what svarness keeps of
// it: the handlers and tools every loaded file registered, as the hooks
// and tools a conversation takes. An extension is a TypeScript or
// JavaScript file whose default export is a function taking this API, as
// in Pi (docs/extensions.md).
import type {
	ExtraTool,
	HookedCall,
	ToolHooks,
} from '@svarness/core';
import { destructive_reason, redact_text } from '@svarness/local';

// What a handler gets besides the event.
export type UserContext = {
	// The workspace folder.
	cwd: string;
	// Aborts when the turn is stopped.
	signal: AbortSignal;
	ui: {
		// Asks the user yes or no, on both screens. False when they say no,
		// dismiss it, or the turn stops.
		confirm(question: string, detail?: string): Promise<boolean>;
		// Shows a line under the composer.
		notify(text: string): void;
	};
};

type Maybe<T> = T | void | Promise<T | void>;

export type ToolCallHandler = (
	call: HookedCall,
	ctx: UserContext,
) => Maybe<{ block: true; reason?: string }>;

export type ToolResultHandler = (
	result: HookedCall & { text: string; is_error: boolean },
	ctx: UserContext,
) => Maybe<{ text: string }>;

export type UserExtensionApi = {
	// Before any tool runs, built-in ones included: `{ block: true }` stops
	// the call and the model reads the reason.
	on(event: 'tool_call', handler: ToolCallHandler): void;
	// After a tool ran: `{ text }` is what the model reads instead.
	on(event: 'tool_result', handler: ToolResultHandler): void;
	// A tool the model may call.
	register_tool(tool: ExtraTool): void;
	// Detectors svarness ships and does not use itself, for an extension
	// that wants them (examples/ beside this file).
	helpers: {
		// The text with likely secrets replaced by [REDACTED:…] markers.
		redact(text: string): string;
		// Why a shell command may destroy work Git cannot restore, when run
		// in `cwd`; undefined when it is not destructive.
		destructive(
			command: string,
			cwd: string,
		): Promise<string | undefined>;
	};
};

// What `ui` needs from the app; the rest of the context is the registry's.
export type UserUi = UserContext['ui'];

const default_reason = 'Blocked by an extension.';

// Everything the loaded files registered.
export class UserExtensions {
	readonly tools: ExtraTool[] = [];
	// The files that loaded, and why each of the others did not.
	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];
	readonly #calls: ToolCallHandler[] = [];
	readonly #results: ToolResultHandler[] = [];

	// The API one file registers with.
	api(): UserExtensionApi {
		return {
			on: (event: string, handler: never) => {
				if (event === 'tool_call') this.#calls.push(handler);
				else if (event === 'tool_result') this.#results.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			register_tool: (tool) => void this.tools.push(tool),
			helpers: {
				redact: (text) => redact_text(text).text,
				destructive: (command, cwd) =>
					destructive_reason(command, cwd),
			},
		};
	}

	// The handlers as one pair of hooks. `ready` settles when the files have
	// loaded, so a call made while they load still meets them. The first
	// handler that blocks wins; each result handler sees the text the one
	// before it left.
	hooks(
		ready: () => Promise<void>,
		context: (signal: AbortSignal) => UserContext,
	): ToolHooks {
		return {
			before: async (call, signal) => {
				await ready();

				for (const handler of this.#calls) {
					const answer = await handler(call, context(signal));

					if (answer?.block) return answer.reason ?? default_reason;
				}

				return undefined;
			},
			after: async (call, result, signal) => {
				let text: string | undefined;

				for (const handler of this.#results) {
					const answer = await handler(
						{ ...call, ...result, text: text ?? result.text },
						context(signal),
					);

					if (answer) ({ text } = answer);
				}

				return text;
			},
		};
	}
}
