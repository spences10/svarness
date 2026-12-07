import { dirname, join } from 'node:path';
import { McpSession, type ServerStatus } from '@svarness/mcp';
import type { Extension } from '../extension';

// What follows the state in a server's line.
const detail_of = (s: ServerStatus) => {
	if (s.state === 'connected')
		return `, ${s.tools} ${s.tools === 1 ? 'tool' : 'tools'}`;

	return s.state === 'failed' ? `, ${s.error}` : '';
};

const server_line = (s: ServerStatus) =>
	`- ${s.name} (${s.source}): ${s.state}${detail_of(s)}`;

// What /mcp shows: each server with its state, then the skipped entries.
export function mcp_report(session: McpSession | undefined) {
	if (!session) return 'MCP servers are not available here.';
	const lines = session.status().map(server_line);
	const problems = session.problems.map((p) => `- skipped ${p}`);

	return lines.length + problems.length === 0
		? 'No MCP servers configured. See docs/mcp.md.'
		: ['MCP servers', ...lines, ...problems].join('\n');
}

// MCP servers from ~/.config/svarness/mcp.json and .svarness/mcp.json,
// connected in the background; their tools go to the model.
export const mcp: Extension<McpSession> = {
	id: 'mcp',
	commands: [
		{
			id: 'mcp',
			label: '/mcp',
			description: 'List MCP servers, their state and tools',
		},
	],
	start(live) {
		const session = new McpSession({
			cwd: live.cwd,
			files: {
				// The user file sits beside the credentials.
				user: join(dirname(live.auth_path), 'mcp.json'),
				project: join(live.cwd, '.svarness', 'mcp.json'),
			},
			// Project servers wait for project trust (docs/trust.md).
			trusted: () => live.trust?.trusted() === true,
		});

		void session.start();

		// A changed decision reloads the servers when it changes which load.
		live.trust?.listen(() => {
			if (
				session.untrusted.length > 0 ||
				session.status().some((s) => s.source === 'project')
			)
				void session.restart();
		});

		if (session.untrusted.length > 0)
			live.trust?.ask('.svarness/mcp.json adds MCP servers.');

		return session;
	},
	tools: (session) => session?.tools() ?? [],
	mount: (_host, session) => ({
		run: () => ({ kind: 'message', text: mcp_report(session) }),
		dispose: () => void session?.stop(),
	}),
	web: {
		terminal_only:
			'it has no screen of its own: /mcp prints text and tool results are text in the reply, which both screens show',
	},
};
