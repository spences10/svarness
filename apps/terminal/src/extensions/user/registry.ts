// Everything the loaded files registered. The public contract is in extension-api.ts.
import { ExtensionKeys } from '@svarness/app/extensions/keys';
import {
	duplicate_command,
	registered_command,
} from '@svarness/app/extensions/registered-command';
import { registered_skills } from '@svarness/app/extensions/registered-skills';
import { RegisteredTools } from '@svarness/app/extensions/registered-tools';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { registered_theme } from '@svarness/app/settings/registered-theme';
import type { ToolHooks } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionKeyHandler,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from '@svarness/domain/extension-api';
import type { ExtensionSandboxProvider } from '@svarness/domain/extension-sandbox';
import { destructive_reason, redact_text } from '@svarness/local';
import { themes, type Theme } from '@svarness/presentation';
import { validate_sandbox_providers } from '@svarness/sandbox';
import { createSubscriber } from 'svelte/reactivity';
import * as v from 'valibot';

const default_reason = 'Blocked by an extension.';

// Tell the model which extension blocked the call.
export const blocked_reason = (reason: string, file: string) =>
	`${reason} (blocked by the extension ${file})`;

type ExtensionContextFor = (source: string) => ExtensionContext;

type FileRegistrations = {
	file: string;
	tools: RegisteredTools;
	ready: ((ctx: ExtensionContext) => void | Promise<void>)[];
	blur: (() => void)[];
	keys: ExtensionKeyHandler[];
	trust: ((trusted: boolean) => void)[];
	request?: string;
	decision?: boolean;
	providers: ExtensionSandboxProvider[];
	palettes: Theme[];
	skill_dirs: string[];
	commands: ReturnType<typeof registered_command>[];
	calls: ToolCallHandler[];
	results: ToolResultHandler[];
	reports: FilesChangedHandler[];
	cleanup: (() => void)[];
};

export class UserExtensions {
	readonly #files: FileRegistrations[] = [];
	readonly #starting = new Set<FileRegistrations>();
	readonly #cwd: string;
	readonly #config_dir: string;
	readonly #settings: ExtensionSettings;
	readonly #trust: LiveContext['trust'];
	readonly #keys = new ExtensionKeys();
	readonly #lifetime = new AbortController();
	#context?: ExtensionContextFor;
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
	ui?: (
		source: string,
		signal: AbortSignal,
	) => ExtensionContext['ui'];
	notify: (text: string) => void = () => {};

	// The files that loaded, and why each of the others did not.
	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];

	// Package files move on update. Keep their settings and secrets by entry.
	readonly package_ids = new Map<string, string>();

	identity(file: string) {
		return this.package_ids.get(file) ?? file;
	}

	constructor(
		cwd = process.cwd(),
		settings = new ExtensionSettings(),
		trust?: LiveContext['trust'],
		config_dir = cwd,
	) {
		this.#cwd = cwd;
		this.#config_dir = config_dir;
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

	#registered<T>(get: (file: FileRegistrations) => T[]) {
		this.#subscribe();

		return this.#files.flatMap(get);
	}

	get skill_dirs() {
		return [...new Set(this.#registered((f) => f.skill_dirs))];
	}

	get tools() {
		return this.#registered(({ file, tools }) =>
			tools.read((error) =>
				this.notify(
					`Extension tool source failed: ${file}: ${error}`,
				),
			),
		);
	}

	get commands(): readonly ExtensionCommand[] {
		return this.#registered(({ commands }) =>
			commands.map(({ metadata }) => metadata),
		);
	}

	command(name: string) {
		for (const { file, commands } of this.#files) {
			const entry = commands.find(
				({ command }) => command.name === name,
			);

			if (entry) return { file, command: entry.command };
		}

		return undefined;
	}

	// A broken lifecycle handler must not prevent the others from running.
	async #deliver(file: string, label: string, run: () => void) {
		try {
			await Promise.resolve(run());
		} catch (error) {
			this.notify(
				`Extension ${label} failed: ${file}: ${String(error)}`,
			);
		}
	}

	#release({ file, cleanup }: FileRegistrations) {
		for (const stop of cleanup.splice(0))
			void this.#deliver(file, 'cleanup', stop);
	}

	dispose() {
		if (this.signal.aborted) return;
		this.#lifetime.abort();
		this.#context = undefined;
		this.ui = undefined;
		this.blur();

		for (const file of this.#starting) this.#release(file);

		for (const file of this.#files.splice(0)) this.#release(file);
		this.#update?.();
		this.notify = () => {};
	}

	// Only the mounted terminal supplies a context. Scratch loads never do.
	ready(context: ExtensionContextFor) {
		if (this.#context || this.signal.aborted) return;
		this.#context = context;

		for (const file of this.#files) this.#start(file);
	}

	#start({ file, ready }: FileRegistrations) {
		const context = this.#context;

		if (!context) return;

		for (const handler of ready.splice(0)) {
			if (this.signal.aborted) return;
			void this.#deliver(file, 'ready handler', () =>
				handler(context(file)),
			);
		}
	}

	// Publish all contributions together, only after setup succeeds.
	async register(
		setup: (api: ExtensionApi) => void | Promise<void>,
		source = '',
		owned: readonly ExtensionCommand[] = [],
	) {
		if (this.signal.aborted) return;

		const file: FileRegistrations = {
			file: source,
			tools: new RegisteredTools(this.#files),
			ready: [],
			blur: [],
			keys: [],
			trust: [],
			providers: [],
			palettes: [],
			skill_dirs: [],
			commands: [],
			calls: [],
			results: [],
			reports: [],
			cleanup: [],
		};

		const choices = this.#settings.choices(this.identity(source));

		this.#starting.add(file);

		try {
			const result = setup(this.#api(file, choices.register, owned));

			if (result) await result;

			if (this.signal.aborted) return;

			// A different async setup may have published while this one waited.
			for (const { command } of file.commands)
				if (this.command(command.name))
					throw duplicate_command(command.name);
			file.tools.check();

			if (file.providers.length) {
				if (this.add_providers)
					file.cleanup.push(this.add_providers(file.providers));
				else validate_sandbox_providers(file.providers);
			}

			if (file.palettes.length) this.add_themes?.(file.palettes);
			choices.publish();
			this.#files.push(file);
			const { commands, tools, skill_dirs } = file;

			if (commands.length || !tools.empty || skill_dirs.length)
				this.#update?.();
		} finally {
			this.#starting.delete(file);

			if (!this.#files.includes(file)) this.#release(file);
		}

		if (file.decision !== undefined)
			this.#project_trust(file, file.decision);

		if (file.request) this.#trust?.ask(file.request);
		this.#start(file);
	}

	#during_setup(file: FileRegistrations, what: string) {
		if (!this.#starting.has(file))
			throw new Error(`Register ${what} during setup.`);
	}

	#api(
		file: FileRegistrations,
		register_setting: ExtensionApi['register_setting'],
		owned: readonly ExtensionCommand[],
	): ExtensionApi {
		const published = () => this.#files.includes(file);

		const active = () =>
			!this.signal.aborted &&
			(this.#starting.has(file) || published());

		const update = (
			...args: Parameters<RegisteredTools['update']>
		) => {
			if (!active()) return;
			file.tools.update(...args);

			if (published()) this.#update?.();
		};

		return {
			cwd: this.#cwd,
			config_dir: this.#config_dir,
			ui: (signal) => {
				signal.throwIfAborted();

				if (!this.ui || !published() || this.signal.aborted)
					throw new Error('Extension UI is unavailable.');

				return this.ui(file.file, signal);
			},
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
				else if (event === 'blur') file.blur.push(handler);
				else if (event === 'ready') {
					file.ready.push(handler);

					if (published()) this.#start(file);
				} else if (event === 'project_trust')
					file.trust.push(handler);
				else throw new Error(`No event named ${event}.`);
			},
			on_dispose: (handler) => {
				file.cleanup.push(handler);

				if (!active()) this.#release(file);
			},
			register_setting,
			register_command: (command) => {
				this.#during_setup(file, 'commands');
				const entry = registered_command(command, owned);
				const { name } = entry.command;

				if (file.commands.some((c) => c.command.name === name))
					throw duplicate_command(name);
				file.commands.push(entry);
			},
			register_skills: (path) => {
				this.#during_setup(file, 'skills');
				file.skill_dirs.push(registered_skills(file.file, path));
			},
			register_theme: (input) =>
				this.#theme(file, registered_theme(input)),
			register_tool: (tool) => update([tool], true),
			register_tools: (tools) => update(tools),
			register_tool_source: (names, read) => {
				this.#during_setup(file, 'tool sources');
				file.tools.reserve(names, read);
			},
			register_sandbox_provider: (entry) => {
				this.#during_setup(file, 'sandbox providers');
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

	#theme(file: FileRegistrations, theme: Theme) {
		const taken = (other: Theme) => other.name === theme.name;

		if (
			themes.some(taken) ||
			file.palettes.some(taken) ||
			this.#files.some((f) => f.palettes.some(taken))
		)
			throw new Error(`Theme name "${theme.name}" is already taken.`);
		file.palettes.push(theme);
	}

	#project_trust(
		{ file, trust }: FileRegistrations,
		trusted: boolean,
	) {
		for (const handler of trust.slice())
			void this.#deliver(file, 'trust handler', () =>
				handler(trusted),
			);
	}

	blur() {
		this.#keys.blur();

		for (const { file, blur } of this.#files)
			for (const handler of blur.slice())
				void this.#deliver(file, 'blur handler', handler);
	}

	key(
		event: ExtensionKeyEvent,
		context: ExtensionContextFor,
	): boolean {
		return this.#keys.dispatch(
			event,
			this.#files,
			context,
			this.notify,
		);
	}

	async report(
		files: readonly string[],
		context: ExtensionContextFor,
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

	// Calls wait for setup. The first block wins; each result handler
	// sees the text the previous one left.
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
