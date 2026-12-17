import type { TeamSlot } from '@svarness/app/agent/slot';
import { ExtensionKeys } from '@svarness/app/extensions/keys';
import { FileRegistrations } from '@svarness/app/extensions/registrations';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { workflow_registration } from '@svarness/app/extensions/workflow';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { open_url } from '@svarness/app/system';
import type { ToolHooks } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionMessaging,
	MentionProvider,
} from '@svarness/domain/extension-api';
import type { Theme } from '@svarness/presentation';
import { createSubscriber } from 'svelte/reactivity';
import * as v from 'valibot';
import type { SandboxHost } from '@svarness/domain/extension-sandbox';
import { extension_helpers } from '@svarness/app/extensions/helpers';

const default_reason = 'Blocked by an extension.';

export const blocked_reason = (reason: string, file: string) =>
	`${reason} (blocked by the extension ${file})`;

type ExtensionContextFor = (source: string) => ExtensionContext;

export class UserExtensions {
	readonly #files: FileRegistrations[] = [];
	readonly #starting = new Set<FileRegistrations>();
	readonly #cwd: string;
	readonly #interactive: boolean;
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
	sandbox_host?: Omit<SandboxHost, 'changed'>;

	get sandbox() {
		this.#subscribe();

		return this.#files.find((file) => file.sandbox)?.sandbox;
	}
	replays?: Parameters<typeof workflow_registration>[2];
	conversation?: Parameters<typeof workflow_registration>[3];
	ui?: (
		source: string,
		signal: AbortSignal,
	) => ExtensionContext['ui'];
	notify: (text: string) => void = () => {};

	readonly loaded: string[] = [];
	readonly failed: { file: string; error: string }[] = [];

	readonly package_ids = new Map<string, string>();

	identity(file: string) {
		return this.package_ids.get(file) ?? file;
	}

	constructor(
		cwd = process.cwd(),
		settings = new ExtensionSettings(),
		trust?: LiveContext['trust'],
		config_dir = cwd,
		interactive = true,
	) {
		this.#cwd = cwd;
		this.#config_dir = config_dir;
		this.#interactive = interactive;
		this.#settings = settings;
		this.#trust = trust;

		if (trust) {
			const stop = trust.listen(() => {
				const trusted = trust.trusted() === true;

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

	#mentions?: MentionProvider;
	#title?: () => string | undefined;

	get mentions() {
		this.#subscribe();

		return this.#mentions;
	}

	get mention_title() {
		this.#subscribe();

		return this.#title?.();
	}

	connect_messaging(open: () => ExtensionMessaging) {
		const file = this.#files.find((f) => f.messaging);

		if (!file?.messaging || this.signal.aborted) return;
		const provider = file.messaging;
		const messaging = open();

		function display(text?: string) {
			const id = messaging.self().id;

			return () => (messaging.self().id === id ? text : undefined);
		}

		void this.#deliver(file.file, 'messaging', () => {
			provider.connect(messaging, (text) => {
				if (this.signal.aborted) return;
				this.#title = display(text);
				this.#update?.();
			});
			this.#mentions = provider.mentions;
			this.#update?.();
		});
	}

	get skill_dirs() {
		return [...new Set(this.#registered((f) => f.skill_dirs))];
	}

	get tools() {
		return this.#registered(({ file, tools }) => {
			if (!this.#settings.tools_active(this.identity(file)))
				return [];

			return tools.read((error) =>
				this.notify(
					`Extension tool source failed: ${file}: ${error}`,
				),
			);
		});
	}

	readonly #waiting = new Set<(slot: TeamSlot) => void>();

	get team() {
		this.#subscribe();

		return this.#files.find((file) => file.team)?.team;
	}

	on_team(start: (team: TeamSlot) => void) {
		const team = this.team;

		if (team) start(team);
		else if (!this.signal.aborted) this.#waiting.add(start);

		return () => this.#waiting.delete(start);
	}

	get workflows() {
		return this.#files.find((file) => file.workflows)?.workflows;
	}

	get commands(): readonly ExtensionCommand[] {
		return this.#registered(({ commands }) =>
			Array.from(commands.values(), ({ metadata }) => metadata),
		);
	}

	command(name: string) {
		for (const { file, commands } of this.#files) {
			const entry = commands.get(name);

			if (entry) return { file, command: entry.command };
		}

		return undefined;
	}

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
		this.#waiting.clear();
		this.#context = undefined;
		this.#mentions = undefined;
		this.#title = undefined;
		this.ui = undefined;
		this.blur();

		for (const file of this.#starting) this.#release(file);

		for (const file of this.#files.splice(0)) this.#release(file);
		this.#update?.();
		this.notify = () => {};
	}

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

	async register(
		setup: (api: ExtensionApi) => void | Promise<void>,
		source = '',
		owned: readonly ExtensionCommand[] = [],
	) {
		if (this.signal.aborted) return;

		const file = new FileRegistrations(source, this.#files);
		const choices = this.#settings.choices(this.identity(source));

		this.#starting.add(file);

		try {
			const result = setup(this.#api(file, choices.register, owned));

			if (result) await result;

			if (this.signal.aborted) return;

			file.check();

			if (file.palettes.length) this.add_themes?.(file.palettes);

			for (const group of file.groups)
				file.cleanup.push(
					this.#settings.add_group(this.identity(source), group),
				);
			choices.publish();
			this.#files.push(file);
			const { team } = file;

			if (team) {
				for (const start of this.#waiting) start(team);
				this.#waiting.clear();
			}

			if (file.discoverable) this.#update?.();
		} finally {
			this.#starting.delete(file);

			if (!this.#files.includes(file)) this.#release(file);
		}

		if (file.decision !== undefined)
			this.#project_trust(file, file.decision);

		if (file.request) this.#trust?.ask(file.request);
		this.#start(file);
	}

	#api(
		file: FileRegistrations,
		register_setting: ExtensionApi['register_setting'],
		owned: readonly ExtensionCommand[],
	): ExtensionApi {
		const starting = () => this.#starting.has(file);
		const resources = file.resources(owned, starting);
		const published = () => this.#files.includes(file);

		const active = () =>
			!this.signal.aborted && (starting() || published());

		const update = (
			...args: Parameters<typeof file.tools.update>
		) => {
			if (!active()) return;
			file.tools.update(...args);

			if (published()) this.#update?.();
		};

		return {
			cwd: this.#cwd,
			config_dir: this.#config_dir,
			interactive: this.#interactive,
			open_url: async (url) => active() && open_url(url),
			ui: (signal) => {
				signal.throwIfAborted();

				if (!this.ui || !published() || this.signal.aborted)
					throw new Error('Extension UI is unavailable.');

				return this.ui(file.file, signal);
			},
			trusted: () => active() && this.#trust?.trusted() === true,
			request_trust: (why) => {
				if (!active()) return;

				if (starting()) file.request = why;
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
			...resources,
			register_workflows: (provider) => {
				file.workflows = workflow_registration(
					resources,
					provider,
					this.replays,
					this.conversation,
				);
			},
			register_sandbox_manager: (create) => {
				if (!starting() || !this.sandbox_host) return;
				file.sandbox = create({
					...this.sandbox_host,
					changed: () => {
						if (published()) this.#update?.();
					},
				});
			},
			sandbox_providers: () =>
				active() ? this.#registered((f) => f.providers) : [],
			register_setting,
			register_tool: (tool) => update([tool], true),
			register_tools: (tools) => update(tools),
			helpers: extension_helpers(),
		};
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
