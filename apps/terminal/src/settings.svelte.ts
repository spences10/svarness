import type { Mode, ReviewRules } from '@svarness/core';
import {
	default_hidden_env,
	default_shell_allowlist,
	merge_list,
	parse_denylist,
	policy_guardrails,
	shipped_policy,
	type LoadedPolicy,
} from '@svarness/local';
import { parse_sandbox_images } from '@svarness/sandbox';
import type { SettingsStore } from '@svarness/settings';
import { spinner_speeds, spinners, themes } from '@svarness/view';
import { basename } from 'node:path';
import { parse_argv } from './args';
import {
	compaction_fields,
	type CompactionChoice,
} from './compaction-fields';
import { image_fields, type ImageSettingKey } from './image-fields';
import type { McpServersView } from './mcp-fields';
import { thinking_levels, type ModelCatalog } from './model-catalog';
import {
	request_fields,
	type RequestChoice,
	type RequestText,
} from './request-fields';
import {
	sandbox_fields,
	type SandboxChoice,
	type SandboxProbeView,
	type SandboxText,
} from './sandbox-fields';
import {
	compaction_settings,
	parse_proxy,
	round_count,
	request_settings,
	shell_rule,
} from './turn-settings';

export type Field =
	| {
			key:
				| 'theme'
				| 'edit_mode'
				| 'shell_review'
				| 'diff_lines'
				| 'tool_rounds'
				| 'agent_limit'
				| CompactionChoice
				| 'prompt_cache'
				| 'context_sidecar'
				| 'project_context'
				| 'project_trust'
				| 'suggest'
				| 'mask_secrets'
				| 'auto_name'
				| 'tab_title'
				| 'title_spinner'
				| 'spinner_speed'
				| RequestChoice
				| SandboxChoice
				| ImageSettingKey;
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
				| 'check'
				| 'shell_allow'
				| 'shell_env'
				| RequestText
				| SandboxText;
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

export const fields: readonly Field[] = [
	{
		key: 'theme',
		label: 'Theme',
		hint: 'Colour palette for the whole terminal.',
		kind: 'choice',
		options: themes.map((t) => ({ value: t.name, label: t.name })),
	},
	{
		key: 'edit_mode',
		label: 'Edit mode',
		hint: 'Auto applies edits immediately; ask reviews each one. ⇧Tab switches for this session only.',
		kind: 'choice',
		options: [
			{ value: 'auto', label: 'Auto-apply' },
			{ value: 'ask', label: 'Ask first' },
		],
	},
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
		key: 'tool_rounds',
		label: 'Tool rounds per turn',
		hint: 'Tool rounds before a turn pauses to ask "Continue?". Enter continues for as many again; Esc stops. Off never pauses: a looping model keeps spending until you stop it (Esc).',
		kind: 'choice',
		options: [
			...['25', '50', '100', '250', '500'].map((n) => ({
				value: n,
				label: n + ' rounds',
			})),
			{ value: 'off', label: 'Off' },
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
		key: 'project_trust',
		label: 'Project trust',
		hint: "Whether a folder's own files that start programs load (.svarness/mcp.json servers): ask once per folder, always, or never. /trust decides for this folder; --approve or --no-approve for one run.",
		kind: 'choice',
		options: [
			{ value: 'ask', label: 'Ask' },
			{ value: 'always', label: 'Always' },
			{ value: 'never', label: 'Never' },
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
	{
		key: 'tab_title',
		label: 'Tab title',
		hint: 'Set the terminal tab and browser tab title to the session name and project, with a spinner while working, ◉ while a review or question waits for you, and ○ when idle.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'title_spinner',
		label: 'Title spinner',
		hint: 'The tab title spinner while the model works.',
		kind: 'choice',
		options: spinners.map((s) => ({
			value: s.value,
			label: s.label,
		})),
	},
	{
		key: 'spinner_speed',
		label: 'Spinner speed',
		hint: 'Time per spinner frame in the tab title.',
		kind: 'choice',
		options: spinner_speeds,
	},
	{
		key: 'provider',
		label: 'Provider',
		hint: 'Where requests go. /login adds a key or sign-in; environment keys also work.',
		kind: 'pick',
		placeholder: 'first set up',
	},
	{
		key: 'model',
		label: 'Model',
		hint: 'Models that can call tools. SVARNESS_MODEL=provider/model overrides it.',
		kind: 'pick',
		placeholder: 'choose one',
	},
	{
		key: 'thinking',
		label: 'Thinking',
		hint: 'How much the model reasons before answering. Higher is slower and costs more.',
		kind: 'choice',
		options: thinking_levels,
	},
	{
		key: 'mask_secrets',
		label: 'Mask secrets',
		hint: 'Replace likely secrets (API keys, tokens, passwords, private keys, your stored keys) in tool output with [REDACTED:…] before the model reads it. A safety net, not a sandbox.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	...image_fields,
	{
		key: 'shell_review',
		label: 'Shell review',
		hint: 'Commands the model runs: follow the edit mode (auto runs, ask reviews); also review in auto mode commands that may destroy work Git cannot restore; or always review except plain allowlisted commands.',
		kind: 'choice',
		options: [
			{ value: 'mode', label: 'Follow edit mode' },
			{ value: 'destructive', label: 'Review destructive' },
			{ value: 'always', label: 'Always review' },
		],
	},
	{
		key: 'shell_allow',
		label: 'Shell allowlist',
		hint: `With Always review: commands that may run unreviewed, comma-separated first words (bun test). Defaults: ${default_shell_allowlist.join(', ')}. !entry removes a default.`,
		kind: 'text',
		placeholder: 'defaults only',
	},
	{
		key: 'shell_env',
		label: 'Hidden env vars',
		hint: `Variable name globs removed before a command runs, comma-separated (*_DSN). Defaults: ${default_hidden_env.join(', ')}. !entry removes a default.`,
		kind: 'text',
		placeholder: 'defaults only',
	},
	...sandbox_fields,
];

// Preferences, saved as they change. The check command is per workspace.
export class Settings {
	theme = $state(themes[0].name);
	edit_mode = $state<Mode>('auto');
	check = $state('');
	diff_lines = $state('12');
	tool_rounds = $state('100');
	agent_limit = $state('4');
	compaction = $state('pi');
	compaction_keep = $state('pi');
	prompt_cache = $state('short');
	request_timeout = $state('pi');
	request_retries = $state('pi');
	max_reply = $state('pi');
	http_proxy = $state('');
	provider = $state('');
	model = $state('');
	thinking = $state('off');
	context_sidecar = $state('on');
	project_context = $state('on');
	// Read at startup and by /trust; a saved decision for the folder wins.
	project_trust = $state('ask');
	// Off: each request is billed. Its cost shows in /usage under Side requests.
	suggest = $state('off');
	auto_name = $state('on');
	tab_title = $state('on');
	title_spinner = $state<string>(spinners[0].value);
	spinner_speed = $state('1000');
	mask_secrets = $state('on');
	block_images = $state('off');
	resize_images = $state('off');
	shell_review = $state('mode');
	shell_allow = $state('');
	shell_env = $state('');
	sandbox_providers = $state('');
	sandbox_images = $state('');
	sandbox_size = $state('default');
	sandbox_network = $state('open');
	sandbox_sites = $state('');
	sandbox_limit = $state('off');
	sandbox_life = $state('provider');
	sandbox_probe = $state('change');
	// What the Sandbox panel shows of the image probes; set once a live
	// session has its sandbox setup (live-model.ts). Absent in the demo.
	sandbox?: SandboxProbeView;
	// The MCP servers the MCP panel lists and turns on and off; set by a
	// live session (live-model.ts). Absent in the demo.
	mcp?: McpServersView;
	// The lists commands are checked against, defaults included.
	shell_lists = $derived({
		allow: merge_list(
			default_shell_allowlist,
			parse_denylist(this.shell_allow),
		),
		hidden: merge_list(
			default_hidden_env,
			parse_denylist(this.shell_env),
		),
	});
	// The guardrails policy files, read again when they change. main.ts
	// points this at the user's and the workspace's files.
	policy: () => LoadedPolicy = shipped_policy;
	// The policy's guardrails; throws while a policy file is not valid.
	get guardrails() {
		return policy_guardrails(this.policy());
	}
	// What the model is told about reviews beyond the edit mode.
	get rules(): ReviewRules {
		const loaded = this.policy();

		return {
			// While the policy is not valid no write runs; say reviews apply.
			outside_writes:
				loaded.error === undefined
					? loaded.policy.review_outside.value
					: true,
			commands: shell_rule(this.shell_review),
		};
	}
	// Conversation options read at each turn, so they follow these settings.
	turn_options = {
		check: () => this.check_argv,
		rules: () => this.rules,
		rounds: () => round_count(this.tool_rounds),
		compaction: () =>
			compaction_settings(this.compaction, this.compaction_keep),
	};
	requests = () => request_settings(this);
	check_argv = $derived.by(() => {
		try {
			const argv = parse_argv(this.check);

			return argv.length ? argv : undefined;
		} catch {
			return undefined;
		}
	});

	#store?: SettingsStore;
	#workspace: string;
	catalog?: ModelCatalog;

	constructor(
		store?: SettingsStore,
		workspace = '',
		catalog?: ModelCatalog,
	) {
		this.#store = store;
		this.#workspace = workspace;
		this.catalog = catalog;

		for (const field of fields) {
			const saved = store?.getSetting(this.#key(field.key));

			if (saved === undefined) continue;

			if (
				field.kind === 'choice' &&
				!field.options.some((o) => o.value === saved)
			)
				continue;
			this.#assign(field.key, saved);
		}
	}

	// The workspace folder's name, for the tab title.
	get project() {
		return basename(this.#workspace);
	}

	#key(key: Field['key']) {
		return key === 'check' ? `check:${this.#workspace}` : key;
	}

	#assign(key: Field['key'], value: string) {
		if (key === 'edit_mode') this.edit_mode = value as Mode;
		else this[key] = value;
	}

	set(key: Field['key'], value: string) {
		if (key === 'check') parse_argv(value); // throws on unfinished quotes

		if (key === 'sandbox_images') parse_sandbox_images(value); // throws on a bad entry

		if (key === 'http_proxy') parse_proxy(value); // throws on a bad URL

		// Model ids belong to one provider.
		if (key === 'provider' && value !== this.provider)
			this.set('model', '');
		this.#assign(key, value);
		this.#store?.setSetting(this.#key(key), value || undefined);
	}

	get(key: Field['key']): string {
		return this[key];
	}

	// Choices the panel offers; thinking levels depend on the chosen model.
	choices(field: Field): readonly { value: string; label: string }[] {
		if (field.kind !== 'choice') return [];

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
