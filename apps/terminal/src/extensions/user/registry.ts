import type { TeamSlot } from '@svarness/app/agent/slot';
import { extension_event_bus } from '@svarness/app/extensions/event-bus';
import { extension_helpers } from '@svarness/app/extensions/helpers';
import { ExtensionKeys } from '@svarness/app/extensions/keys';
import {
	ExtensionLifecycle,
	type ExtensionContextFor,
} from '@svarness/app/extensions/lifecycle';
import { FileRegistrations } from '@svarness/app/extensions/registrations';
import {
	extension_tool_hooks,
	type ToolHookContext,
} from '@svarness/app/extensions/tool-hooks';
import type { LiveContext } from '@svarness/app/extensions/types';
import type { create_workflow } from '@svarness/app/extensions/workflow';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { open_url } from '@svarness/app/system';
import type { SandboxHost } from '@svarness/domain/extension-sandbox';
import type {
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionMessaging,
	ExtensionProvisions,
	ExtensionSecrets,
	ExtensionSessionStart,
	HarnessApi,
	MentionProvider,
} from '@svarness/domain/harness-api';
import type { Theme } from '@svarness/presentation';
import { createSubscriber } from 'svelte/reactivity';
import * as v from 'valibot';

export { blocked_reason } from '@svarness/app/extensions/tool-hooks';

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
	readonly #events = extension_event_bus(this.signal, (message) =>
		this.notify(message),
	);
	readonly #lifecycle = new ExtensionLifecycle(
		this.#files,
		this.signal,
		this.#deliver.bind(this),
	);
	session?: () => ExtensionSessionStart;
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
	replays?: () => ReturnType<typeof create_workflow>;
	ui?: (
		source: string,
		signal: AbortSignal,
	) => ExtensionContext['ui'];
	secrets?: (source: string, signal: AbortSignal) => ExtensionSecrets;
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

	get redactions() {
		if (this.signal.aborted) return [];

		return this.#files.flatMap((file) => file.redactions.values());
	}

	get skill_dirs() {
		return [...new Set(this.#registered((f) => f.skill_dirs))];
	}

	get tools() {
		return this.read_tools();
	}

	read_tools(name?: string) {
		return this.#registered(({ file, tools }) =>
			tools.read(
				(error) =>
					this.notify(
						`Extension tool source failed: ${file}: ${error}`,
					),
				name,
			),
		);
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

	get commands() {
		return this.#registered(({ commands }) =>
			Array.from(commands.values(), ({ metadata }) => metadata),
		);
	}

	command(name: string) {
		this.#subscribe();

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

	#release({ file, cleanup, redactions }: FileRegistrations) {
		redactions.clear();

		for (const stop of cleanup.splice(0))
			void this.#deliver(file, 'cleanup', stop);
	}

	dispose() {
		if (this.signal.aborted) return;
		this.#lifetime.abort();
		this.#waiting.clear();
		this.session = undefined;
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
		this.#lifecycle.ready(context, this.session);
	}

	async register(
		setup: (api: HarnessApi) => void | Promise<void>,
		source = '',
	) {
		if (this.signal.aborted) return;

		const file = new FileRegistrations(source, this.#files);

		const choices = this.#settings.choices(
			this.identity(source),
			(run) => void this.#deliver(source, 'setting change', run),
		);

		file.cleanup.push(() => choices.dispose());

		this.#starting.add(file);

		try {
			const result = setup(this.#api(file, choices.register));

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
		this.#lifecycle.publish(file);
	}

	#manage(
		file: FileRegistrations,
		create: ExtensionProvisions['sandbox'],
	) {
		if (!this.#starting.has(file) || !this.sandbox_host) return;
		file.sandbox = create({
			...this.sandbox_host,
			changed: () => {
				if (this.#files.includes(file)) this.#update?.();
			},
		});
	}

	#secrets({ file }: FileRegistrations) {
		if (!this.secrets)
			throw new Error('Extension secrets are unavailable.');

		return this.secrets(file, this.signal);
	}

	#api(
		file: FileRegistrations,
		register_setting: HarnessApi['register_setting'],
	): HarnessApi {
		const starting = () => this.#starting.has(file);

		const resources = file.resources(starting, (create) =>
			this.#manage(file, create),
		);

		const on: HarnessApi['on'] = (event, handler) => {
			if (event === 'dispose') {
				file.on(event, handler);

				if (!active()) this.#release(file);

				return;
			}

			if (!active()) return;

			file.on(event, handler);

			if (!published()) return;

			if (event === 'ready') this.#lifecycle.run_ready(file);
			else if (event === 'session_start')
				this.#lifecycle.start(file, file.session_start.slice(-1));
		};

		const open_replay = this.replays;
		const published = () => this.#files.includes(file);

		const secrets = () => this.#secrets(file);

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
			events: this.#events(file, published),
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
			on,
			register_redactions: (read) =>
				active() ? file.redactions.register(read) : () => {},
			...resources,
			get secrets() {
				return secrets();
			},
			get replay() {
				return active() ? file.replay(open_replay) : undefined;
			},
			provided: (key) =>
				active() ? this.#registered((f) => [...f.provided(key)]) : [],
			register_setting,
			register_tool: (tool) => update([tool], true),
			register_tools: (tools) => update(tools),
			helpers: extension_helpers(this.#config_dir),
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

	hooks(ready: () => Promise<void>, context: ToolHookContext) {
		return extension_tool_hooks(this.#files, ready, context);
	}
}
