import type { ExtensionCommand } from './types.ts';

// The commands each extension adds. The extensions in
// apps/terminal/src/extensions say `commands: <list>`, and the picker,
// /help, the system prompt and the docs test read `extension_commands`.
// extensions/tools.test.ts checks the two agree.
export const mcp_commands: readonly ExtensionCommand[] = [
	{
		id: 'mcp',
		label: '/mcp',
		description:
			'MCP servers · list, reconnect, enable, disable, login, logout',
		takes_args: true,
	},
];

export const sandbox_commands: readonly ExtensionCommand[] = [
	{
		id: 'sandbox',
		label: '/sandbox',
		description:
			'Sandbox providers for agents · key, forget, clean, probe, status',
		takes_args: true,
	},
];

export const talk_commands: readonly ExtensionCommand[] = [
	{
		id: 'talk',
		label: '/talk',
		description:
			'Dictate (hold Space) · setup, on, off, forget, status',
	},
];

export const user_commands: readonly ExtensionCommand[] = [
	{
		id: 'extensions',
		label: '/extensions',
		description: 'List your own extensions and any that failed',
	},
];

// Every command the extensions add, in the order the extensions are listed.
export const extension_commands: readonly ExtensionCommand[] = [
	...mcp_commands,
	...sandbox_commands,
	...talk_commands,
	...user_commands,
];
