import type {
	ExtensionSettingsGroup,
	ExtensionToggle,
} from 'svarness';
import type { McpSession, ServerStatus } from './session.ts';

export const tool_count = (n: number) =>
	`${n} ${n === 1 ? 'tool' : 'tools'}`;

function server_value(s: ServerStatus): string {
	const states: Record<ServerStatus['state'], string> = {
		disabled: 'Off',
		cached: `On │ ${tool_count(s.tools)} on demand`,
		connecting: 'On │ connecting',
		connected: `On │ ${tool_count(s.tools)}`,
		failed: 'On │ failed',
		'sign-in': 'On │ needs sign-in',
	};

	return states[s.state];
}

function server_tone(state: ServerStatus['state']) {
	if (state === 'disabled') return 'muted';

	if (state === 'connected' || state === 'cached') return 'success';

	return state === 'failed' ? 'danger' : 'warning';
}

function server_toggle(
	session: McpSession,
	s: ServerStatus,
): ExtensionToggle {
	return {
		key: s.name,
		label: s.name,
		hint: [
			`From the ${s.source} mcp.json; tools reached ${s.exposure}.`,
			s.state === 'sign-in' && `/mcp login ${s.name} signs in.`,
			s.error,
		]
			.filter(Boolean)
			.join(' '),
		value: server_value(s),
		tone: server_tone(s.state),
		async toggle() {
			await session.set_enabled(s.name, s.state === 'disabled');
		},
	};
}

export function server_settings(
	session: McpSession,
): ExtensionSettingsGroup {
	return {
		key: 'servers',
		label: 'MCP servers',
		hint: 'Turn each MCP server on or off. Saved as enabled in the mcp.json that defines it (docs/mcp.md).',
		empty:
			'No MCP servers. Add them to ~/.config/svarness/mcp.json (docs/mcp.md).',
		subscribe(publish) {
			const update = () =>
				publish(
					session
						.status()
						.map((status) => server_toggle(session, status)),
				);

			update();

			return session.listen(update);
		},
	};
}
