// What svarness keeps of the user's own extension files: the handlers
// and tools for the conversation, and palettes for both screens.
// api.ts has the API a file is given.
import { registered_theme } from '@svarness/app/settings/registered-theme';
import type { ExtraTool, ToolHooks } from '@svarness/core';
import { destructive_reason, redact_text } from '@svarness/local';
import { built_in_tool_names } from '@svarness/model';
import { themes, type Theme } from '@svarness/view';
import * as v from 'valibot';
import type {
	ExtensionApi,
	ExtensionContext,
	ToolCallHandler,
	ToolResultHandler,
} from './api.ts';

// What `ui` needs from the app; the rest of the context is the registry's.
export type UserUi = ExtensionContext['ui'];

const default_reason = 'Blocked by an extension.';

// A blocked call's reason, naming the file the block came from, so the
// model can say which extension it was.
export const blocked_reason = (reason: string, file: string) =>
	`${reason} (blocked by the extension ${file})`;

type FileRegistrations = {
	// The extension file these came from.
	file: string;
	tools: ExtraTool[];
	palettes: Theme[];
	calls: ToolCallHandler[];
	results: ToolResultHandler[];
};

// Everything the loaded files registered.
export class UserExtensions {
	readonly #files: FileRegistrations[] = [];
	add_themes?: (registered: readonly Theme[]) => void;
	extension_owns: (name: string) => boolean = () => false;

	get tools() {
		return this.#files.flatMap((file) => file.tools);
	}
	// The files that loaded, and why each of the others did not.
	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];

	// Publish a file's tools and hooks together, only after it loads.
	async register(
		setup: (api: ExtensionApi) => void | Promise<void>,
		source = '',
	) {
		const file: FileRegistrations = {
			file: source,
			tools: [],
			palettes: [],
			calls: [],
			results: [],
		};

		await setup({
			on: (event: string, handler: never) => {
				if (event === 'tool_call') file.calls.push(handler);
				else if (event === 'tool_result') file.results.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			register_theme: (input) => {
				const theme = registered_theme(input);
				const taken = (other: Theme) => other.name === theme.name;

				if (
					themes.some(taken) ||
					file.palettes.some(taken) ||
					this.#files.some((f) => f.palettes.some(taken))
				)
					throw new Error(
						`Theme name "${theme.name}" is already taken.`,
					);
				file.palettes.push(theme);
			},
			register_tool: (tool) => {
				const { name } = tool;

				if (
					built_in_tool_names.includes(name) ||
					this.extension_owns(name) ||
					this.tools.some((other) => other.name === name) ||
					file.tools.some((other) => other.name === name)
				)
					throw new Error(`Tool name "${name}" is already taken.`);
				file.tools.push(tool);
			},
			helpers: {
				text: (value) => (v.is(v.string(), value) ? value : ''),
				redact: (text) => redact_text(text).text,
				destructive: (command, cwd) =>
					destructive_reason(command, cwd),
			},
		});
		this.#files.push(file);

		if (file.palettes.length) this.add_themes?.(file.palettes);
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

				for (const { file, calls } of this.#files)
					for (const handler of calls) {
						const answer = await handler(call, context(signal));

						if (answer?.block)
							return blocked_reason(
								answer.reason ?? default_reason,
								file,
							);
					}

				return undefined;
			},
			after: async (call, result, signal) => {
				let text: string | undefined;

				for (const handler of this.#files.flatMap(
					(file) => file.results,
				)) {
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
