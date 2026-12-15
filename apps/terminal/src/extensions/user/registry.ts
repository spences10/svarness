// Everything the loaded files registered. The public contract is in extension-api.ts.
import { commands } from '@svarness/app/commands/commands';
import type { ExtensionCommand } from '@svarness/app/extensions/types';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { registered_theme } from '@svarness/app/settings/registered-theme';
import type { ExtraTool, ToolHooks } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionSlashCommand,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from '@svarness/domain/extension-api';
import { destructive_reason, redact_text } from '@svarness/local';
import { built_in_tool_names } from '@svarness/model';
import { themes, type Theme } from '@svarness/presentation';
import { createSubscriber } from 'svelte/reactivity';
import * as v from 'valibot';

const default_reason = 'Blocked by an extension.';

// A blocked call's reason, naming the file the block came from, so the
// model can say which extension it was.
export const blocked_reason = (reason: string, file: string) =>
	`${reason} (blocked by the extension ${file})`;

const duplicate_command = (name: string) =>
	new Error(`Command name "${name}" is already taken.`);

const command_spec = v.object({
	name: v.pipe(v.string(), v.regex(/^[\p{L}\p{N}_-]+$/u)),
	description: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	takes_args: v.optional(v.boolean()),
	run: v.function(),
});

type FileRegistrations = {
	file: string;
	tools: ExtraTool[];
	palettes: Theme[];
	commands: ExtensionSlashCommand[];
	calls: ToolCallHandler[];
	results: ToolResultHandler[];
	reports: FilesChangedHandler[];
	cleanup: (() => void)[];
};

export class UserExtensions {
	readonly #files: FileRegistrations[] = [];
	readonly #starting = new Set<FileRegistrations>();
	readonly #cwd: string;
	readonly #settings: ExtensionSettings;
	readonly #lifetime = new AbortController();
	#update?: () => void;
	readonly #subscribe = createSubscriber((update) => {
		this.#update = update;

		return () => {
			this.#update = undefined;
		};
	});
	add_themes?: (registered: readonly Theme[]) => void;
	extension_owns: (name: string) => boolean = () => false;
	notify: (text: string) => void = () => {};

	// The files that loaded, and why each of the others did not.
	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];

	constructor(
		cwd = process.cwd(),
		settings = new ExtensionSettings(),
	) {
		this.#cwd = cwd;
		this.#settings = settings;
	}

	get signal() {
		return this.#lifetime.signal;
	}

	get tools() {
		return this.#files.flatMap((file) => file.tools);
	}

	get commands(): readonly ExtensionCommand[] {
		this.#subscribe();

		return this.#files.flatMap((file) =>
			file.commands.map(({ name, description, takes_args }) => ({
				id: name,
				label: `/${name}`,
				description,
				takes_args,
			})),
		);
	}

	command(name: string) {
		return this.#files
			.flatMap((file) => file.commands)
			.find((c) => c.name === name);
	}

	// Keep disposal independent: one broken handler must not leave others running.
	#release({ file, cleanup }: FileRegistrations) {
		const release = async (stop: () => void) => {
			try {
				await Promise.resolve(stop());
			} catch (error) {
				this.notify(
					`Extension cleanup failed: ${file}: ${String(error)}`,
				);
			}
		};

		for (const stop of cleanup.splice(0)) void release(stop);
	}

	dispose() {
		this.#lifetime.abort();

		for (const file of this.#starting) this.#release(file);

		for (const file of this.#files.splice(0)) this.#release(file);
		this.#update?.();
		this.notify = () => {};
	}

	// Publish all contributions together, only after setup succeeds.
	async register(
		setup: (api: ExtensionApi) => void | Promise<void>,
		source = '',
	) {
		if (this.signal.aborted) return;

		const file: FileRegistrations = {
			file: source,
			tools: [],
			palettes: [],
			commands: [],
			calls: [],
			results: [],
			reports: [],
			cleanup: [],
		};

		const choices = this.#settings.choices(source);
		this.#starting.add(file);

		try {
			const result = setup(this.#api(file, choices.register));

			if (result) await result;

			if (this.signal.aborted) return;

			// A different async setup may have published while this one waited.
			for (const { name } of file.commands)
				if (this.command(name)) throw duplicate_command(name);

			if (file.palettes.length) this.add_themes?.(file.palettes);
			choices.publish();
			this.#files.push(file);

			if (file.commands.length) this.#update?.();
		} finally {
			this.#starting.delete(file);

			if (!this.#files.includes(file)) this.#release(file);
		}
	}

	#api(
		file: FileRegistrations,
		register_setting: ExtensionApi['register_setting'],
	): ExtensionApi {
		return {
			cwd: this.#cwd,
			on: (event: string, handler: never) => {
				if (event === 'tool_call') file.calls.push(handler);
				else if (event === 'tool_result') file.results.push(handler);
				else if (event === 'files_changed')
					file.reports.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			on_dispose: (handler) => file.cleanup.push(handler),
			register_setting,
			register_command: (command) => {
				if (!this.#starting.has(file))
					throw new Error('Register commands during setup.');

				if (!v.is(command_spec, command))
					throw new Error('Invalid slash command.');
				const { name, description, takes_args } = command;

				if (
					commands.some((c) => c.id === name) ||
					file.commands.some((c) => c.name === name)
				)
					throw duplicate_command(name);
				file.commands.push({
					name,
					description,
					takes_args,
					run: command.run.bind(command),
				});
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
		};
	}

	async report(files: readonly string[], ctx: ExtensionContext) {
		const notes: string[] = [];

		for (const { file, reports } of this.#files)
			for (const handler of reports) {
				if (ctx.signal.aborted) return undefined;

				try {
					const text = await handler({ files }, ctx);

					if (v.is(v.string(), text) && text.trim()) notes.push(text);
				} catch (error) {
					ctx.ui.notify(
						`Extension report failed: ${file}: ${String(error)}`,
					);
				}
			}

		return notes.join('\n\n') || undefined;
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
