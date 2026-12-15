// Everything the loaded files registered. The public contract is in extension-api.ts.
import { commands } from '@svarness/app/commands/commands';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { registered_theme } from '@svarness/app/settings/registered-theme';
import type { ExtraTool, ToolHooks } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionKeyHandler,
	ExtensionSlashCommand,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from '@svarness/domain/extension-api';
import type { ExtensionSandboxProvider } from '@svarness/domain/extension-sandbox';
import { destructive_reason, redact_text } from '@svarness/local';
import { built_in_tool_names } from '@svarness/model';
import { themes, type Theme } from '@svarness/presentation';
import { validate_sandbox_providers } from '@svarness/sandbox';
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

// Snapshot the offered name without losing rich results or a method's receiver.
const offered_tool = (tool: ExtraTool): ExtraTool => ({
	...tool,
	name: tool.name,
	run: tool.run.bind(tool),
});

type KeyOwner = { file: string; handler: ExtensionKeyHandler };

type FileRegistrations = {
	file: string;
	tools: ExtraTool[];
	keys: ExtensionKeyHandler[];
	trust: ((trusted: boolean) => void)[];
	request?: string;
	decision?: boolean;
	providers: ExtensionSandboxProvider[];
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
	readonly #trust: LiveContext['trust'];
	// An unclaimed press is still available to a hold handler on repeat.
	readonly #held = new Map<string, KeyOwner | undefined>();
	readonly #lifetime = new AbortController();
	#update?: () => void;
	readonly #subscribe = createSubscriber((update) => {
		this.#update = update;

		return () => {
			this.#update = undefined;
		};
	});
	add_themes?: (registered: readonly Theme[]) => void;
	add_providers?: (
		entries: readonly ExtensionSandboxProvider[],
	) => () => void;
	extension_owns: (name: string) => boolean = () => false;
	notify: (text: string) => void = () => {};

	// The files that loaded, and why each of the others did not.
	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];

	constructor(
		cwd = process.cwd(),
		settings = new ExtensionSettings(),
		trust?: LiveContext['trust'],
	) {
		this.#cwd = cwd;
		this.#settings = settings;
		this.#trust = trust;

		if (trust) {
			const stop = trust.listen(() => {
				const trusted = trust.trusted() === true;

				// A pending setup receives only the latest change, after publication.
				for (const file of this.#starting) file.decision = trusted;

				for (const file of this.#files)
					this.#project_trust(file, trusted);
			});

			this.signal.addEventListener('abort', stop, { once: true });
		}
	}

	get signal() {
		return this.#lifetime.signal;
	}

	get tools() {
		this.#subscribe();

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
		for (const { file, commands } of this.#files) {
			const command = commands.find((c) => c.name === name);

			if (command) return { file, command };
		}

		return undefined;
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
		this.blur();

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
			keys: [],
			trust: [],
			providers: [],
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
			this.#check_tools(file, file.tools);

			if (file.providers.length) {
				if (this.add_providers)
					file.cleanup.push(this.add_providers(file.providers));
				else validate_sandbox_providers(file.providers);
			}

			if (file.palettes.length) this.add_themes?.(file.palettes);
			choices.publish();
			this.#files.push(file);

			if (file.commands.length || file.tools.length) this.#update?.();
		} finally {
			this.#starting.delete(file);

			if (!this.#files.includes(file)) this.#release(file);
		}

		if (file.decision !== undefined)
			this.#project_trust(file, file.decision);

		if (file.request) this.#trust?.ask(file.request);
	}

	#check_tools(
		owner: FileRegistrations,
		tools: readonly ExtraTool[],
	) {
		const taken = new Set(built_in_tool_names);

		for (const file of this.#files)
			if (file !== owner)
				for (const tool of file.tools) taken.add(tool.name);

		for (const { name } of tools) {
			if (taken.has(name) || this.extension_owns(name))
				throw new Error(`Tool name "${name}" is already taken.`);
			taken.add(name);
		}
	}

	#api(
		file: FileRegistrations,
		register_setting: ExtensionApi['register_setting'],
	): ExtensionApi {
		const active = () =>
			!this.signal.aborted &&
			(this.#starting.has(file) || this.#files.includes(file));

		const register_tools = (
			tools: readonly ExtraTool[],
			append = false,
		) => {
			if (!active()) return;
			const next = append ? [...file.tools] : [];

			for (const tool of tools) next.push(offered_tool(tool));
			this.#check_tools(file, next);
			file.tools = next;

			if (this.#files.includes(file)) this.#update?.();
		};

		return {
			cwd: this.#cwd,
			trusted: () => active() && this.#trust?.trusted() === true,
			request_trust: (why) => {
				if (!active()) return;

				if (this.#starting.has(file)) file.request = why;
				else this.#trust?.ask(why);
			},
			notify: (text) => {
				if (active()) this.notify(text);
			},
			on: (event: string, handler: never) => {
				if (!active()) return;

				if (event === 'tool_call') file.calls.push(handler);
				else if (event === 'tool_result') file.results.push(handler);
				else if (event === 'files_changed')
					file.reports.push(handler);
				else if (event === 'key') file.keys.push(handler);
				else if (event === 'project_trust') file.trust.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			on_dispose: (handler) => {
				file.cleanup.push(handler);

				if (!active()) this.#release(file);
			},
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
			register_tool: (tool) => register_tools([tool], true),
			register_tools: (tools) => register_tools(tools),
			register_sandbox_provider: (entry) => {
				if (!this.#starting.has(file))
					throw new Error('Register sandbox providers during setup.');
				file.providers.push(entry);
			},
			helpers: {
				text: (value) => (v.is(v.string(), value) ? value : ''),
				redact: (text) => redact_text(text).text,
				destructive: (command, cwd) =>
					destructive_reason(command, cwd),
			},
		};
	}

	#project_trust(
		{ file, trust }: FileRegistrations,
		trusted: boolean,
	) {
		const deliver = async (handler: (trusted: boolean) => void) => {
			try {
				await Promise.resolve(handler(trusted));
			} catch (error) {
				this.notify(
					`Extension trust handler failed: ${file}: ${String(error)}`,
				);
			}
		};

		for (const handler of trust.slice()) void deliver(handler);
	}

	blur() {
		this.#held.clear();
	}

	key(
		event: ExtensionKeyEvent,
		context: (source: string) => ExtensionContext,
	): boolean {
		const send = ({ file, handler }: KeyOwner) => {
			try {
				return handler(event, context(file)) === true;
			} catch (error) {
				this.notify(
					`Extension key handler failed: ${file}: ${String(error)}`,
				);

				return false;
			}
		};

		if (event.kind === 'press') this.#held.set(event.name, undefined);
		else if (!this.#held.has(event.name)) return false;

		const owner = this.#held.get(event.name);

		if (event.kind === 'release') this.#held.delete(event.name);

		if (owner) {
			send(owner);

			return true;
		}

		if (event.kind === 'release') return false;

		for (const { file, keys } of this.#files)
			for (const handler of keys) {
				const next = { file, handler };

				if (!send(next)) continue;
				this.#held.set(event.name, next);

				return true;
			}

		return false;
	}

	async report(
		files: readonly string[],
		context: (source: string) => ExtensionContext,
	) {
		const notes: string[] = [];

		for (const { file, reports } of this.#files)
			for (const handler of reports) {
				const ctx = context(file);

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
		context: (
			signal: AbortSignal,
			source: string,
		) => ExtensionContext,
	): ToolHooks {
		return {
			before: async (call, signal) => {
				await ready();

				for (const { file, calls } of this.#files)
					for (const handler of calls) {
						const answer = await handler(call, context(signal, file));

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

				for (const { file, results } of this.#files)
					for (const handler of results) {
						const answer = await handler(
							{ ...call, ...result, text: text ?? result.text },
							context(signal, file),
						);

						if (answer) ({ text } = answer);
					}

				return text;
			},
		};
	}
}
