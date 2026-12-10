import { mcp_commands } from '@svarness/app/extensions/commands';
import { mcp_command } from '@svarness/app/extensions/mcp/commands';
import { McpSlot } from '@svarness/app/extensions/mcp/servers.svelte';
import { open_url } from '@svarness/app/system';
import { mcp_auth_path, McpSession } from '@svarness/mcp';
import { dirname, join } from 'node:path';
import { extension_panel, type Extension } from '../extension.ts';
import LoginPanel from './login-panel.svelte';

export {
	McpServers,
	McpSlot,
} from '@svarness/app/extensions/mcp/servers.svelte';

// MCP servers from ~/.config/svarness/mcp.json and .svarness/mcp.json,
// connected in the background; their tools go to the model.
export const mcp: Extension<McpSlot> = {
	id: 'mcp',
	commands: mcp_commands,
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
			oauth_path: mcp_auth_path(live.auth_path),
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

		return new McpSlot(session, open_url);
	},
	tools: (slot) => slot?.session.tools() ?? [],
	mount: (_host, slot) => ({
		run: (_command, args) => mcp_command(args, slot?.session),
		panel(id) {
			const [panel, server] = id.split(':');

			return slot && panel === 'login' && server
				? extension_panel(LoginPanel, {
						session: slot.session,
						open_url: slot.open_url,
						server,
					})
				: undefined;
		},
		dispose: () => void slot?.session.stop(),
	}),
	web: {
		terminal_only:
			'/mcp prints text and tool results are text in the reply, which both screens show; sign-in waits for the browser redirect on this machine, so it runs in the terminal',
	},
};
