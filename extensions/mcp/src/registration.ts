import type { ExtensionApi } from '@svarness/domain/extension-api';
import { mcp_command, mcp_command_info } from './commands.ts';
import type { McpSlot } from './servers.svelte.ts';

export function mcp_registration(slot: McpSlot | undefined) {
	return (api: ExtensionApi) => {
		api.register_command({
			...mcp_command_info,
			run: (args, { ui, signal }) =>
				mcp_command(args, slot, ui.panel.bind(ui), signal),
		});

		if (!slot) return;

		const { session } = slot;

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
	};
}
