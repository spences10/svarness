import {
	unlimited_rounds,
	type CompactionSettings,
	type ContextStore,
	type Mode,
	type ReviewRules,
} from '@svarness/core';
import {
	create_guardrails,
	default_hidden_env,
	default_shell_allowlist,
	merge_list,
	parse_denylist,
} from '@svarness/local';
import type { SettingsStore } from '@svarness/settings';
import { themes } from '@svarness/view';
import { parse_argv } from './args';

export type Field =
	| {
			key:
				| 'theme'
				| 'edit_mode'
				| 'outside_writes'
				| 'shell_review'
				| 'diff_lines'
				| 'tool_rounds'
				| 'compaction'
				| 'context_sidecar'
				| 'project_context'
				| 'suggest'
				| 'mask_secrets'
				| 'auto_name';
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
			key: 'check' | 'deny' | 'shell_allow' | 'shell_env';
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

// What settings need from pi's catalogue. Never credentials.
export type ModelCatalog = {
	provider_name(id: string): string;
	model(
		provider: string,
		id: string,
	): { thinking: readonly string[] } | undefined;
};

export const thinking_levels = [
	{ value: 'off', label: 'Off' },
	{ value: 'minimal', label: 'Minimal' },
	{ value: 'low', label: 'Low' },
	{ value: 'medium', label: 'Medium' },
	{ value: 'high', label: 'High' },
	{ value: 'xhigh', label: 'Extra high' },
	{ value: 'max', label: 'Max' },
] as const;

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
		key: 'compaction',
		label: 'Compact automatically',
		hint: "After a turn, once fewer than this many tokens of the model's window are left, the model summarises the older turns and the latest ~20k tokens stay as they are. One extra request each time, billed for the turns it reads (see /usage). /compact does it now.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: '16k left (Pi default)' },
			{ value: '32768', label: '32k left' },
			{ value: '65536', label: '64k left' },
			{ value: 'off', label: 'Off' },
		],
	},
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
		key: 'deny',
		label: 'Secrets denylist',
		hint: 'Extra globs the model may never read, list or write, comma-separated (*.sqlite, notes/private). Exact names: secrets does not cover secrets.ts. !entry removes a default (!.git).',
		kind: 'text',
		placeholder: 'defaults only',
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
	{
		key: 'outside_writes',
		label: 'Outside writes',
		hint: 'Writes outside the workspace: always reviewed (prompt-injection protection), or follow the edit mode.',
		kind: 'choice',
		options: [
			{ value: 'review', label: 'Always review' },
			{ value: 'mode', label: 'Follow edit mode' },
		],
	},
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
];

// When to compact by itself; Pi's default fills in what a choice leaves out.
export function compaction_settings(
	choice: string,
): CompactionSettings {
	if (choice === 'off') return { enabled: false };

	return choice === 'pi'
		? { enabled: true }
		: { enabled: true, reserve_tokens: Number(choice) };
}

// The tool rounds a saved choice stands for; Off is unlimited.
export function round_count(choice: string): number {
	if (choice === 'off') return unlimited_rounds;

	return Number(choice) || 100;
}

// The Shell review choice as a review rule; Follow edit mode is none.
const shell_rule = (choice: string) =>
	choice === 'always' || choice === 'destructive'
		? choice
		: undefined;

// Preferences, saved as they change. The check command is per workspace.
export class Settings {
	theme = $state(themes[0].name);
	edit_mode = $state<Mode>('auto');
	check = $state('');
	diff_lines = $state('12');
	tool_rounds = $state('100');
	compaction = $state('pi');
	provider = $state('');
	model = $state('');
	thinking = $state('off');
	context_sidecar = $state('on');
	project_context = $state('on');
	// Off: each request is billed. Its cost shows in /usage under Side requests.
	suggest = $state('off');
	auto_name = $state('on');
	deny = $state('');
	mask_secrets = $state('on');
	outside_writes = $state('review');
	shell_review = $state('mode');
	shell_allow = $state('');
	shell_env = $state('');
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
	// The guardrails policy for this denylist, rebuilt when it changes.
	guardrails = $derived(
		create_guardrails({
			deny: parse_denylist(this.deny),
			review_outside: this.outside_writes !== 'mode',
		}),
	);
	// What the model is told about reviews beyond the edit mode.
	rules: ReviewRules = $derived({
		outside_writes: this.outside_writes !== 'mode',
		commands: shell_rule(this.shell_review),
	});
	// Conversation options read at each turn, so they follow these settings.
	turn_options = {
		check: () => this.check_argv,
		rules: () => this.rules,
		rounds: () => round_count(this.tool_rounds),
		compaction: () => compaction_settings(this.compaction),
	};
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

	#key(key: Field['key']) {
		return key === 'check' ? `check:${this.#workspace}` : key;
	}

	#assign(key: Field['key'], value: string) {
		if (key === 'edit_mode') this.edit_mode = value as Mode;
		else this[key] = value;
	}

	set(key: Field['key'], value: string) {
		if (key === 'check') parse_argv(value); // throws on unfinished quotes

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

// The sidecar for the model, or nothing while the setting is off.
export const gated_context =
	(
		settings: Pick<Settings, 'context_sidecar'>,
		source: () => ContextStore | undefined,
	) =>
	() =>
		settings.context_sidecar === 'on' ? source() : undefined;
