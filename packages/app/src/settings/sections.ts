import { approval_fields } from './approval-fields.ts';

// The sections of the settings panel's first screen (rows.ts):
// most used first. Each row key belongs to exactly one section; the
// order here is the order on screen. settings.test.ts fails for a row
// left out. Search ignores sections and lists matching rows flat.
export const settings_sections = [
	{
		id: 'model',
		title: 'Model',
		hint: 'Provider, model, thinking level and your role.',
		keys: ['provider', 'model', 'thinking', 'model_default', 'role'],
	},
	{
		id: 'approvals',
		title: 'Approvals',
		hint: 'What svarness asks you about before it goes on.',
		keys: approval_fields.map((f) => f.key),
	},
	{
		id: 'turns',
		title: 'Turns and agents',
		hint: 'Agents, message queue and extra requests.',
		keys: [
			'agent_limit',
			'steering_mode',
			'follow_up_mode',
			'suggest',
			'auto_name',
		],
	},
	{
		id: 'context',
		title: 'Context and compaction',
		hint: 'What the model reads, and when older turns are summarised.',
		keys: [
			'context_window',
			'compaction',
			'compaction_keep',
			'context_sidecar',
			'project_context',
		],
	},
	{
		id: 'requests',
		title: 'Requests and caching',
		hint: 'Prompt cache, timeouts, retries, reply length, proxy and images.',
		keys: [
			'prompt_cache',
			'request_timeout',
			'request_retries',
			'max_reply',
			'http_proxy',
			'block_images',
			'resize_images',
		],
	},
	{
		id: 'observability',
		title: 'Observability log',
		hint: 'How long the event log keeps its history.',
		keys: ['retention_days', 'retention_events'],
	},
	{
		id: 'storage',
		title: 'Storage',
		hint: 'Where the database is, and how long sessions are kept.',
		keys: ['database_path', 'session_days', 'undo_days'],
	},
	{
		id: 'shell',
		title: 'Shell',
		hint: 'Environment variables hidden from the commands the model runs.',
		keys: ['shell_env'],
	},
	{
		id: 'sandboxes',
		title: 'Sandboxes and MCP',
		hint: 'Where agents run, and the MCP servers.',
		keys: ['sandbox', 'mcp'],
	},
	{
		id: 'appearance',
		title: 'Appearance',
		hint: 'Theme, Git status and diff, activity, badges, widget width, motion, splash and tab title.',
		keys: [
			'theme',
			'git_status',
			'git_diff',
			'activity_display',
			'badge_style',
			'diff_lines',
			'widget_width',
			'reduce_motion',
			'splash',
			'tab_title',
			'title_spinner',
			'spinner_speed',
		],
	},
] as const;

export const extensions_section = {
	id: 'extensions',
	title: 'Extensions',
	hint: 'Turn extensions on or off. Changes marked * take effect on /reload.',
} as const;

// The section a row key is in.
export function section_of(key?: string) {
	if (key?.startsWith('extension:')) return extensions_section;

	return settings_sections.find((s) => s.keys.some((k) => k === key));
}
