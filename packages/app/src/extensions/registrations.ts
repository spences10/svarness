import type {
	HarnessApi,
	ExtensionContext,
	ExtensionKeyHandler,
	ExtensionMessagingProvider,
	ExtensionProvision,
	ExtensionProvisions,
	ExtensionSessionEnd,
	ExtensionSessionHandler,
	ExtensionSessionStart,
	ExtensionSettingsGroup,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from '@svarness/domain/harness-api';
import type {
	ExtensionSandboxProvider,
	SandboxManager,
} from '@svarness/domain/extension-sandbox';
import { themes, type Theme } from '@svarness/presentation';
import { dirname, resolve } from 'node:path';
import * as v from 'valibot';
import { TeamSlot } from '../agent/slot.ts';
import { registered_theme } from '../settings/registered-theme.ts';
import { ExtensionRedactions } from './credentials.ts';
import {
	duplicate_command,
	registered_command,
} from './registered-command.ts';
import { registered_providers } from './registered-providers.ts';
import { RegisteredTools } from './registered-tools.ts';
import type { create_workflow } from './workflow.ts';

type Consumers = {
	[K in keyof ExtensionProvisions]: (
		value: ExtensionProvisions[K],
	) => void;
};

const provision_key = v.pipe(v.string(), v.nonEmpty());

type ResourceApi = Pick<
	HarnessApi,
	| 'provide'
	| 'register_agents'
	| 'register_command'
	| 'register_messaging'
	| 'register_skills'
	| 'register_settings_group'
	| 'register_tool_source'
	| 'register_sandbox_provider'
	| 'register_theme'
>;

export class FileRegistrations {
	readonly file: string;
	readonly #published: readonly FileRegistrations[];
	readonly tools: RegisteredTools;
	readonly redactions = new ExtensionRedactions();
	team?: TeamSlot;
	messaging?: ExtensionMessagingProvider;
	#replay?: HarnessApi['replay'];
	readonly commands = new Map<
		string,
		ReturnType<typeof registered_command>
	>();
	readonly skill_dirs: string[] = [];
	readonly groups: ExtensionSettingsGroup[] = [];
	providers: ExtensionSandboxProvider[] = [];
	sandbox?: SandboxManager;
	readonly palettes: Theme[] = [];
	readonly ready: ((
		ctx: ExtensionContext,
	) => void | Promise<void>)[] = [];
	readonly session_start: ExtensionSessionHandler<ExtensionSessionStart>[] =
		[];
	readonly session_end: ExtensionSessionHandler<ExtensionSessionEnd>[] =
		[];
	readonly blur: (() => void)[] = [];
	readonly keys: ExtensionKeyHandler[] = [];
	readonly trust: ((trusted: boolean) => void)[] = [];
	readonly calls: ToolCallHandler[] = [];
	readonly results: ToolResultHandler[] = [];
	readonly reports: FilesChangedHandler[] = [];
	readonly cleanup: (() => void)[] = [];
	readonly #offers = new Map<string, ExtensionProvision<string>[]>();
	request?: string;
	decision?: boolean;

	constructor(file: string, published: readonly FileRegistrations[]) {
		this.file = file;
		this.#published = published;
		this.tools = new RegisteredTools(published);
	}

	on(event: string, handler: never) {
		if (event === 'tool_call') this.calls.push(handler);
		else if (event === 'tool_result') this.results.push(handler);
		else if (event === 'files_changed') this.reports.push(handler);
		else if (event === 'key') this.keys.push(handler);
		else if (event === 'blur') this.blur.push(handler);
		else if (event === 'ready') this.ready.push(handler);
		else if (event === 'session_end') this.session_end.push(handler);
		else if (event === 'session_start')
			this.session_start.push(handler);
		else if (event === 'project_trust') this.trust.push(handler);
		else throw new Error(`No event named ${event}.`);
	}

	provided<K extends string>(key: K) {
		const offers =
			key === 'sandbox.provider'
				? this.providers
				: (this.#offers.get(key) ?? []);

		// SAFETY: a host key stores only values its consumer accepted; any other key is typed unknown.
		return offers as readonly ExtensionProvision<K>[];
	}

	get workflows() {
		return this.tools.workflows;
	}

	replay(open?: () => ReturnType<typeof create_workflow>) {
		if (this.#replay) return this.#replay;
		const create = open?.();

		if (create) this.#replay = Object.freeze(create(this.tools));

		return this.#replay;
	}

	#offer(key: string, value: ExtensionProvision<string>) {
		const offers = this.#offers.get(key);

		if (offers) offers.push(value);
		else this.#offers.set(key, [value]);
	}

	// Only a provider can inherit its former built-in fields, never arbitrary host keys.
	owns_legacy_setting(key: string) {
		if (
			this.team &&
			(key === 'agent_limit' || key === 'branch_prompt')
		)
			return true;

		return (
			!!this.sandbox &&
			/^sandbox_(providers|images|size|network|sites|limit|life|probe|user_files|prompt)$/.test(
				key,
			)
		);
	}

	get discoverable() {
		return (
			this.commands.size > 0 ||
			!this.tools.empty ||
			this.skill_dirs.length > 0 ||
			this.providers.length > 0 ||
			!!this.team ||
			!!this.sandbox ||
			!!this.messaging
		);
	}

	check() {
		for (const name of this.commands.keys())
			if (this.#published.some((other) => other.commands.has(name)))
				throw duplicate_command(name);
		this.tools.check();

		if (this.providers.length)
			this.providers = registered_providers(
				this.providers,
				this.#published.some((file) => file.sandbox)
					? this.#published.flatMap((file) => file.providers)
					: [],
			);
	}

	resources(
		starting: () => boolean,
		manage: Consumers['sandbox'],
	): ResourceApi {
		function during_setup(what: string) {
			if (!starting())
				throw new Error(`Register ${what} during setup.`);
		}

		const consumers: Consumers = {
			agents: (create) => {
				const team = new TeamSlot(create);
				this.tools.reserve(team.tool_names, () => team.tools());
				this.team = team;
				this.cleanup.push(() => team.dispose());
			},
			messaging: (provider) => {
				this.messaging = provider;
			},
			sandbox: manage,
			'sandbox.provider': (entry) => {
				this.providers.push(entry);
			},
		};

		const offer = <K extends keyof ExtensionProvisions>(
			key: K,
			what: string,
			value: ExtensionProvisions[K],
		) => {
			during_setup(what);
			consumers[key](value);
			this.#offer(key, value);
		};

		return {
			provide: (key, value) => {
				if (!v.is(provision_key, key))
					throw new Error('Invalid provision key.');

				if (Object.hasOwn(consumers, key))
					// SAFETY: the key selects the consumer whose input type ExtensionProvision gives this value.
					offer(key as never, `"${key}"`, value as never);
				else {
					during_setup(`"${key}"`);
					this.#offer(key, value);
				}
			},
			register_messaging: (provider) =>
				offer('messaging', 'messaging', provider),
			register_agents: (create) => offer('agents', 'agents', create),
			register_command: (command) => {
				during_setup('commands');
				const entry = registered_command(command);
				const { name } = entry.command;

				if (this.commands.has(name)) throw duplicate_command(name);
				this.commands.set(name, entry);
			},
			register_settings_group: (group) => {
				during_setup('settings groups');
				this.groups.push(group);
			},
			register_skills: (path) => {
				during_setup('skills');

				if (
					!v.is(v.string(), path) ||
					!path.trim() ||
					path.includes('\0')
				)
					throw new Error('Invalid skills directory.');

				this.skill_dirs.push(resolve(dirname(this.file), path));
			},
			register_tool_source: (names, read) => {
				during_setup('tool sources');
				this.tools.reserve(names, read);
			},
			register_sandbox_provider: (entry) =>
				offer('sandbox.provider', 'sandbox providers', entry),
			register_theme: (input) => {
				const theme = registered_theme(input);
				const taken = (other: Theme) => other.name === theme.name;

				if (
					themes.some(taken) ||
					this.palettes.some(taken) ||
					this.#published.some((f) => f.palettes.some(taken))
				)
					throw new Error(
						`Theme name "${theme.name}" is already taken.`,
					);
				this.palettes.push(theme);
			},
		};
	}
}
