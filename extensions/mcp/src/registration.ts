import { join } from 'node:path';
import type { HarnessApi } from 'svarness';
import { mcp_command, mcp_command_info } from './commands.ts';
import { server_settings } from './servers.ts';
import { McpSession } from './session.ts';

type McpApi = Pick<
	HarnessApi,
	| 'cwd'
	| 'config_dir'
	| 'trusted'
	| 'notify'
	| 'request_trust'
	| 'open_url'
	| 'register_command'
	| 'register_settings_group'
	| 'register_tools'
	| 'on'
> & {
	helpers: Pick<HarnessApi['helpers'], 'private_file'>;
};

export default function register_mcp(api: McpApi) {
	const session = new McpSession({
		cwd: api.cwd,
		files: {
			user: join(api.config_dir, 'mcp.json'),
			project: join(api.cwd, '.svarness', 'mcp.json'),
		},
		cache_file: (id) =>
			api.helpers.private_file(
				join(api.config_dir, 'mcp-cache', id + '.json'),
			),
		oauth_file: api.helpers.private_file(
			join(api.config_dir, 'mcp-auth.json'),
			{
				redact: [
					['servers', '*', 'tokens', 'access_token'],
					['servers', '*', 'tokens', 'refresh_token'],
					['servers', '*', 'tokens', 'id_token'],
					['servers', '*', 'clientInformation', 'client_secret'],
					[
						'servers',
						'*',
						'clientInformation',
						'registration_access_token',
					],
					['servers', '*', 'codeVerifier'],
					['servers', '*', 'oauthState'],
				],
			},
		),
	});

	const slot = { session, open_url: api.open_url.bind(api) };
	api.register_settings_group(server_settings(session));
	api.register_command({
		...mcp_command_info,
		run: (args, { ui, signal }) =>
			mcp_command(args, slot, ui.panel.bind(ui), signal),
	});

	const unsubscribe = session.listen(() => {
		try {
			api.register_tools(session.tools());
		} catch (error) {
			api.register_tools([]);
			api.notify(`MCP tools unavailable: ${String(error)}`);
		}
	});

	api.on('dispose', () => {
		unsubscribe();

		return session.stop();
	});
	api.on('project_trust', () => session.trust_changed());
	void session.start(() => api.trusted());

	if (session.untrusted.length > 0)
		api.request_trust('.svarness/mcp.json adds MCP servers.');
}
