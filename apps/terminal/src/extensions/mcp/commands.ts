import type { McpSession, ServerStatus } from '@svarness/mcp';
import type { ExtensionResult } from '../extension';

export const mcp_usage =
	'/mcp · /mcp reconnect|enable|disable|login|logout <server>';

// What follows the state in a server's line.
const detail_of = (s: ServerStatus) => {
	if (s.state === 'connected')
		return `, ${s.tools} ${s.tools === 1 ? 'tool' : 'tools'}`;

	if (s.state === 'sign-in') return ` · /mcp login ${s.name}`;

	return s.state === 'failed' ? `, ${s.error}` : '';
};

// `label` follows the name: the source, and in the list the exposure.
const server_line = (s: ServerStatus, label: string = s.source) =>
	`- ${s.name} (${label}): ${s.state === 'sign-in' ? 'needs sign-in' : s.state}${detail_of(s)}`;

// What /mcp shows: each server with its state, then the skipped entries.
function mcp_report(session: McpSession | undefined) {
	if (!session) return 'MCP servers are not available here.';

	const lines = session
		.status()
		.map((s) => server_line(s, `${s.source}, ${s.exposure}`));

	const problems = session.problems.map((p) => `- skipped ${p}`);

	return lines.length + problems.length === 0
		? 'No MCP servers configured. See docs/mcp.md.'
		: ['MCP servers', ...lines, ...problems, mcp_usage].join('\n');
}

const message = (text: string): ExtensionResult => ({
	kind: 'message',
	text,
});

// One server's line after an action changed it.
export const server_now = (session: McpSession, name: string) =>
	server_line(session.status().find((s) => s.name === name)!).slice(
		2,
	);

export async function mcp_command(
	args: string,
	session: McpSession | undefined,
): Promise<ExtensionResult> {
	const [action = '', name = ''] = args.trim().split(/\s+/);

	if (!action || !session) return message(mcp_report(session));

	if (!name) throw new Error(`Usage: ${mcp_usage}`);

	switch (action) {
		case 'reconnect':
			await session.reconnect(name);

			return message(server_now(session, name));
		case 'enable':
		case 'disable':
			await session.set_enabled(name, action === 'enable');

			return message(
				`${server_now(session, name)} · for this session; set "enabled" in mcp.json to keep it.`,
			);
		case 'login':
			session.check_sign_in(name);

			return { kind: 'panel', panel: `login:${name}` };
		case 'logout':
			return message(
				(await session.sign_out(name))
					? `Removed the stored sign-in for ${name}. ${server_now(session, name)}`
					: `No sign-in was stored for ${name}.`,
			);
		default:
			throw new Error(`Usage: ${mcp_usage}`);
	}
}
