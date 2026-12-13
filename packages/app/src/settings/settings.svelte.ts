import { default_hidden_env, merge_list } from '@svarness/local';
import { parse_sandbox_images } from '@svarness/sandbox';
import type { SettingsStore } from '@svarness/settings';
import {
	approval_field,
	approval_fields,
	spinners,
	theme_named,
	themes,
	type ApprovalKey,
	type ApprovalValues,
} from '@svarness/view';
import { basename } from 'node:path';
import { parse_argv } from '../args.ts';
import {
	thinking_levels,
	type ModelCatalog,
} from '../model-catalog.ts';
import { SectionFolds } from '../section-folds.svelte.ts';
import {
	compaction_fields,
	type CompactionChoice,
} from './compaction-fields.ts';
import { context_windows } from './context-window.ts';
import { display_fields, theme_field } from './display-fields.ts';
import {
	image_fields,
	type ImageSettingKey,
} from './image-fields.ts';
import type { McpServersView } from './mcp-fields.ts';
import {
	default_retention_days,
	default_retention_events,
	observability_fields,
	type ObservabilityChoice,
} from './observability-fields.ts';
import { queue_fields, type QueueChoice } from './queue-fields.ts';
import {
	request_fields,
	type RequestChoice,
	type RequestText,
} from './request-fields.ts';
import {
	default_sandbox_user_files,
	sandbox_fields,
	type SandboxChoice,
	type SandboxProbeView,
	type SandboxText,
} from './sandbox-fields.ts';
import {
	SessionModel,
	is_model_field,
} from './session-model.svelte.ts';
import {
	storage_fields,
	type DatabaseView,
	type StorageChoice,
	type StorageText,
} from './storage-fields.ts';
import {
	parse_proxy,
	request_settings,
	turn_options_of,
} from './turn-settings.ts';

export type Field =
	| {
			key:
				| 'theme'
				| ApprovalKey
				| 'activity_display'
				| 'diff_lines'
				| QueueChoice
				| 'agent_limit'
				| CompactionChoice
				| 'prompt_cache'
				| 'context_sidecar'
				| 'project_context'
				| 'suggest'
				| 'auto_name'
				| 'reduce_motion'
				| 'splash'
				| 'tab_title'
				| 'title_spinner'
				| 'spinner_speed'
				| RequestChoice
				| SandboxChoice
				| ImageSettingKey
				| ObservabilityChoice
				| StorageChoice;
			label: string;
			hint: string;
			kind: 'choice';
			options: readonly { value: string; label: string }[];
	  }
	| {
			key: 'thinking';
			label: string;
			hint: string;
			kind: 'choice';
			// Every level; the panel offers those the chosen model accepts.
			options: readonly { value: string; label: string }[];
	  }
	| {
			key:
				| 'context_window'
				| 'check'
				| 'shell_env'
				| RequestText
				| SandboxText
				| StorageText;
			label: string;
			hint: string;
			kind: 'text';
			placeholder: string;
	  }
	| {
			// Opens a list to pick from.
			key: 'provider' | 'model';
			label: string;
			hint: string;
			kind: 'pick';
			placeholder: string;
	  };

// The entries of a comma-separated setting, trimmed, blanks dropped.
const comma_list = (text: string) =>
	text
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);

export const fields: readonly Field[] = [
	theme_field(),
	...approval_fields,
	{
		key: 'check',
		label: 'Check command',
		hint: 'Runs after each turn that changed files, in this workspace. Not a shell: arguments only.',
		kind: 'text',
		placeholder: 'none',
	},
	{
		key: 'diff_lines',
		label: 'Inline diff',
		hint: 'How many diff lines to show for each edit in the transcript.',
		kind: 'choice',
		options: [
			{ value: '6', label: '6 lines' },
			{ value: '12', label: '12 lines' },
			{ value: '24', label: '24 lines' },
			{ value: '0', label: 'Full' },
		],
	},
	{
		key: 'agent_limit',
		label: 'Agents at once',
		hint: 'How many agents started with agent_spawn run at the same time; the rest wait in a queue. Each running agent makes its own model requests.',
		kind: 'choice',
		options: ['1', '2', '4', '8'].map((n) => ({
			value: n,
			label: n === '1' ? '1 agent' : n + ' agents',
		})),
	},
	...compaction_fields,
	{
		key: 'prompt_cache',
		label: 'Prompt cache',
		hint: 'How long the provider keeps the start of each request (system prompt, tools, earlier turns) so the next request reads it at a lower price. Every request of a session sends the session id as the cache key. Off: nothing is cached. Providers that cache by themselves may ignore the length.',
		kind: 'choice',
		options: [
			{ value: 'short', label: '5 minutes (Pi default)' },
			{ value: 'long', label: '1 hour' },
			{ value: 'none', label: 'Off' },
		],
	},
	...request_fields,
	{
		key: 'context_sidecar',
		label: 'Context sidecar',
		hint: 'Store oversized tool output locally so the model can search it instead of erroring.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'project_context',
		label: 'Project context',
		hint: 'Send AGENTS.md or CLAUDE.md and .agents/skills from this workspace to the model. Off: only your ~/.agents files.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'suggest',
		label: 'Next-prompt suggestion',
		hint: 'After each turn settles, ask the model once for a short prompt you might send next, shown as ghost text Tab takes. One extra request per turn.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'auto_name',
		label: 'Name sessions',
		hint: 'After the first exchange settles, ask the model once for a short name for the session. A name you set with /name is kept. One extra request per session.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	...display_fields,
	{
		key: 'provider',
		label: 'Provider',
		hint: 'Where this session sends requests. /login adds a key or sign-in; environment keys also work.',
		kind: 'pick',
		placeholder: 'first set up',
	},
	{
		key: 'model',
		label: 'Model',
		hint: 'Model for this session. /model default saves it for new sessions. SVARNESS_MODEL overrides it.',
		kind: 'pick',
		placeholder: 'choose one',
	},
	{
		key: 'thinking',
		label: 'Thinking',
		hint: 'How much the model reasons in this session. Higher is slower and costs more.',
		kind: 'choice',
		options: thinking_levels,
	},
	...image_fields,
	{
		key: 'shell_env',
		label: 'Hidden env vars',
		hint: `Variable name globs removed before a command runs, comma-separated (*_DSN). Defaults: ${default_hidden_env.join(', ')}. !entry removes a default.`,
		kind: 'text',
		placeholder: 'defaults only',
	},
	...queue_fields,
	...sandbox_fields,
	...observability_fields,
	...storage_fields,
];

// Preferences, saved as they change. The check command is per workspace.
export class Settings {
	#chosen = $state(themes[0].name);
	get theme() {
		return this.active_theme.name;
	}
	set theme(name: string) {
		this.#chosen = name;
	}
	check = $state('');
	activity_display = $state('compact');
	diff_lines = $state('12');
	enter_reply = $state('steer');
	steering_mode = $state('all');
	follow_up_mode = $state('one-at-a-time');
	agent_limit = $state('4');
	readonly windows: ReturnType<typeof context_windows>;
	get context_window() {
		return this.windows.shown(
			this.model_override ?? this.session_model.value,
			this.catalog,
		);
	}
	compaction = $state('pi');
	compaction_keep = $state('pi');
	prompt_cache = $state('short');
	request_timeout = $state('pi');
	request_retries = $state('pi');
	max_reply = $state('pi');
	http_proxy = $state('');
	readonly session_model: SessionModel;
	readonly model_override?: { provider: string; model: string };
	get provider() {
		return this.session_model.value.provider;
	}
	get model() {
		return this.session_model.value.model;
	}
	get thinking() {
		return this.session_model.value.thinking;
	}
	context_sidecar = $state('on');
	project_context = $state('on');
	// Read at startup and by /trust; a saved decision for the folder wins.
	project_trust = $state('ask');
	// Off: each request is billed. Its cost shows in /usage under Side requests.
	suggest = $state('off');
	auto_name = $state('on');
	reduce_motion = $state('off');
	splash = $state('on');
	tab_title = $state('on');
	title_spinner = $state<string>(spinners[0].value);
	spinner_speed = $state('1000');
	retention_days = $state(default_retention_days);
	retention_events = $state(default_retention_events);
	// The saved database path, or empty for the default. It is kept in
	// config.json, not in the database (storage-fields.ts).
	database_path = $state('');
	// Days since a session was used before it is deleted; 0 keeps it for ever.
	session_days = $state('0');
	undo_days = $state('0');
	block_images = $state('off');
	resize_images = $state('off');
	branch_prompt = $state('on');
	ask_user = $state('on');
	sandbox_prompt = $state('on');
	// The Approvals values, as the browser twin's page reads them.
	approval_values(): ApprovalValues {
		return {
			branch_prompt: this.branch_prompt,
			project_trust: this.project_trust,
			ask_user: this.ask_user,
			sandbox_prompt: this.sandbox_prompt,
		};
	}
	// Saves an Approvals choice the browser twin sent; throws for a value
	// the field does not offer.
	async set_approval(key: ApprovalKey, value: string) {
		if (!approval_field(key)?.options.some((o) => o.value === value))
			throw new Error('Unknown approval option.');
		this.set(key, value);
	}
	// The folded sections of the panel's first screen.
	folds = new SectionFolds();
	shell_env = $state('');
	sandbox_providers = $state('');
	sandbox_images = $state('');
	sandbox_size = $state('default');
	sandbox_network = $state('open');
	sandbox_sites = $state('');
	sandbox_limit = $state('off');
	sandbox_life = $state('provider');
	sandbox_probe = $state('change');
	sandbox_user_files = $state(default_sandbox_user_files);
	// The Sandbox panel's image probes; set by a live session. Absent in the demo.
	sandbox?: SandboxProbeView;
	// The database this app opened; set by a live session. Absent in the demo.
	database?: DatabaseView;
	// The MCP panel's servers; set by a live session. Absent in the demo.
	mcp?: McpServersView;
	// The variable name globs removed before a command runs, defaults
	// included.
	hidden_env = $derived(
		merge_list(default_hidden_env, comma_list(this.shell_env)),
	);
	// Conversation options read at each turn, so they follow these settings.
	turn_options = turn_options_of(this);
	requests = () => request_settings(this);
	check_argv = $derived.by(() => {
		try {
			const argv = parse_argv(this.check);

			return argv.length ? argv : undefined;
		} catch {
			return undefined;
		}
	});

	// Tells the panel which database is open and what path is saved for it.
	use_database(view: DatabaseView) {
		this.database = view;
		this.database_path = view.saved ?? '';
	}

	#store?: SettingsStore;
	#workspace: string;
	catalog?: ModelCatalog;
	palettes = $state.raw(themes);
	add_themes(registered: typeof themes) {
		this.palettes = [...this.palettes, ...registered];
	}
	// Browsing changes both screens without replacing the saved name.
	preview_theme = $state<string>();
	get active_theme() {
		return theme_named(
			this.preview_theme ?? this.#chosen,
			this.palettes,
		);
	}

	constructor(
		store?: SettingsStore,
		workspace = '',
		catalog?: ModelCatalog,
		model_override?: { provider: string; model: string },
	) {
		this.session_model = new SessionModel(store);
		this.windows = context_windows(store);
		this.model_override = model_override;
		this.#store = store;
		this.#workspace = workspace;
		this.catalog = catalog;

		for (const field of fields) {
			if (is_model_field(field.key) || field.key === 'context_window')
				continue;
			const saved = store?.getSetting(this.#key(field.key));

			if (saved === undefined) continue;

			if (
				field.kind === 'choice' &&
				field.key !== 'theme' &&
				!field.options.some((o) => o.value === saved)
			)
				continue;
			this[field.key] = saved;
		}
	}

	// The workspace folder's name, for the tab title.
	get project() {
		return basename(this.#workspace);
	}

	#key(key: Field['key']) {
		return key === 'check' ? `check:${this.#workspace}` : key;
	}

	set(key: Field['key'], value: string) {
		if (key === 'check') parse_argv(value); // throws on unfinished quotes

		if (key === 'sandbox_images') parse_sandbox_images(value); // throws on a bad entry

		if (key === 'http_proxy') parse_proxy(value); // throws on a bad URL

		if (key === 'context_window')
			return this.windows.save(
				this.model_override ?? this.session_model.value,
				value,
			);

		if (key === 'database_path') {
			this.database_path =
				this.database?.save(value.trim() || undefined) ?? '';

			return;
		}

		if (is_model_field(key))
			return this.session_model.select({ [key]: value });
		this[key] = value;
		this.#store?.setSetting(this.#key(key), value || undefined);
	}

	get(key: Field['key']): string {
		return this[key];
	}

	// Choices the panel offers; thinking levels depend on the chosen model.
	choices(field: Field): readonly { value: string; label: string }[] {
		if (field.kind !== 'choice') return [];

		if (field.key === 'theme')
			return theme_field(this.palettes).options;

		if (field.key !== 'thinking') return field.options;

		const levels =
			this.catalog?.model(this.provider, this.model)?.thinking ?? [];

		return field.options.filter((o) => levels.includes(o.value));
	}

	// A field's value as the panel and docs/settings.md show it.
	shown(field: Field): string {
		if (field.kind === 'pick')
			return this.describe(field.key) || field.placeholder;
		const value = this.get(field.key);

		if (field.kind === 'text') return value || field.placeholder;

		return (
			field.options.find((o) => o.value === value)?.label ?? value
		);
	}

	// Shown for a pick field.
	describe(key: 'provider' | 'model'): string {
		if (key === 'model') return this.model;

		return this.provider
			? (this.catalog?.provider_name(this.provider) ?? this.provider)
			: '';
	}
}
