// What svarness keeps of the user's own extension files: the handlers
// and tools every loaded file registered, as the hooks and tools a
// conversation takes. api.ts has the API a file is given.
import type { ExtraTool, ToolHooks } from '@svarness/core';
import * as v from 'valibot';
import { destructive_reason, redact_text } from '@svarness/local';
import type {
	ExtensionApi,
	ExtensionContext,
	ToolCallHandler,
	ToolResultHandler,
} from './api.ts';

// What `ui` needs from the app; the rest of the context is the registry's.
export type UserUi = ExtensionContext['ui'];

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
	api(): ExtensionApi {
		return {
			on: (event: string, handler: never) => {
				if (event === 'tool_call') this.#calls.push(handler);
				else if (event === 'tool_result') this.#results.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			register_tool: (tool) => void this.tools.push(tool),
			helpers: {
				text: (value) => (v.is(v.string(), value) ? value : ''),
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
		context: (signal: AbortSignal) => ExtensionContext,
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
