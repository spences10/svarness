import { mcp_commands } from '@svarness/app/extensions/commands';
import { open_url } from '@svarness/app/system';
import {
	mcp_auth_path,
	mcp_command,
	McpSession,
	McpSlot,
} from '@svarness/mcp';
import { dirname, join } from 'node:path';
import { extension_panel, type Extension } from '../extension.ts';
import LoginPanel from './login-panel.svelte';

// MCP servers from ~/.config/svarness/mcp.json and .svarness/mcp.json,
// connected in the background; their tools go to the model.
export const mcp: Extension<McpSlot> = {
	id: 'mcp',
	switch: {
		label: 'MCP',
		hint: 'Connect configured servers and offer their tools to the model.',
	},
	commands: mcp_commands,
	start(live) {
		const session = new McpSession({
			cwd: live.cwd,
			files: {
				// The user file sits beside the credentials.
				user: join(dirname(live.auth_path), 'mcp.json'),
				project: join(live.cwd, '.svarness', 'mcp.json'),
			},
			oauth_path: mcp_auth_path(live.auth_path),
		});

		return new McpSlot(session, open_url);
	},
	setup(api, { session }) {
		const unsubscribe = session.listen(() => {
			try {
				api.register_tools(session.tools());
			} catch (error) {
				// A rejected replacement must not leave disconnected tools live.
				api.register_tools([]);
				api.notify(`MCP tools unavailable: ${String(error)}`);
			}
		});

		api.on_dispose(() => {
			unsubscribe();

			return session.stop();
		});
		api.on('project_trust', () => session.trust_changed());
		void session.start(() => api.trusted());

		if (session.untrusted.length > 0)
			api.request_trust('.svarness/mcp.json adds MCP servers.');
	},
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
	}),
};
