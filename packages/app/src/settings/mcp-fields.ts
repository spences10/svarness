import type { ServerStatus } from '@svarness/mcp';

export type McpServersView = {
	readonly list: ServerStatus[];
	readonly error: string;
	toggle(name: string): Promise<void>;
};

export const mcp_row = {
	key: 'mcp',
	label: 'MCP servers',
	hint: 'Turn each MCP server on or off. Saved as enabled in the mcp.json that defines it (docs/mcp.md).',
	kind: 'group',
} as const;

export type McpServerRow = {
	key: string;
	label: string;
	hint: string;
	kind: 'server';
	status: ServerStatus;
};

const tool_count = (n: number) =>
	`${n} ${n === 1 ? 'tool' : 'tools'}`;

export function server_value(s: ServerStatus): string {
	const states: Record<ServerStatus['state'], string> = {
		disabled: 'Off',
		connecting: 'On · connecting',
		connected: `On · ${tool_count(s.tools)}`,
		failed: 'On · failed',
		'sign-in': 'On · needs sign-in',
	};

	return states[s.state];
}

export const server_row = (s: ServerStatus): McpServerRow => ({
	key: `mcp:${s.name}`,
	label: s.name,
	hint: [
		`From the ${s.source} mcp.json; tools reached ${s.exposure}.`,
		s.state === 'sign-in' && `/mcp login ${s.name} signs in.`,
		s.error,
	]
		.filter(Boolean)
		.join(' '),
	kind: 'server',
	status: s,
});

export const no_servers =
	'No MCP servers. Add them to ~/.config/svarness/mcp.json (docs/mcp.md).';
