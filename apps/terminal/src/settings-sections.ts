import { approval_fields } from '@svarness/view';

// The sections of the settings panel's first screen (settings-rows.ts):
// most used first. Each row key belongs to exactly one section; the
// order here is the order on screen. settings.test.ts fails for a row
// left out. Search ignores sections and lists matching rows flat.
export const settings_sections = [
	{
		id: 'model',
		title: 'Model',
		hint: 'Provider, model, thinking level and your role.',
		keys: ['provider', 'model', 'thinking', 'role'],
	},
	{
		id: 'approvals',
		title: 'Approvals',
		hint: 'Which actions wait for your review, and which prompts pause a turn.',
		keys: approval_fields.map((f) => f.key),
	},
	{
		id: 'turns',
		title: 'Turns and agents',
		hint: 'Agents, message queue, check command and extra requests.',
		keys: [
			'agent_limit',
			'steering_mode',
			'follow_up_mode',
			'check',
			'suggest',
			'auto_name',
		],
	},
	{
		id: 'context',
		title: 'Context and compaction',
		hint: 'What the model reads, and when older turns are summarised.',
		keys: [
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
		id: 'shell',
		title: 'Shell and secrets',
		hint: 'Commands that run unreviewed, hidden variables and masking.',
		keys: ['shell_allow', 'shell_env', 'mask_secrets'],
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
		hint: 'Theme, splash, diff length and the tab title.',
		keys: [
			'theme',
			'splash',
			'splash_style',
			'diff_lines',
			'tab_title',
			'title_spinner',
			'spinner_speed',
		],
	},
] as const;

// The section a row key is in.
export function section_of(key?: string) {
	return settings_sections.find((s) => s.keys.some((k) => k === key));
}
