import { McpSignInCancelledError } from '@earendil-works/pi-mcp/oauth';
import type { ExtensionContext } from '@svarness/domain/extension-api';
import type { McpSlot } from './servers.svelte.ts';
import type { McpSession, ServerStatus } from './session.ts';

export const mcp_command_info = {
	name: 'mcp',
	description:
		'MCP servers · list, reconnect, enable, disable, login, logout',
	takes_args: true,
} as const;

const mcp_usage =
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
function mcp_report(session: McpSession) {
	const lines = session
		.status()
		.map((s) => server_line(s, `${s.source}, ${s.exposure}`));

	const problems = session.problems.map((p) => `- skipped ${p}`);

	return lines.length + problems.length === 0
		? 'No MCP servers configured. See docs/mcp.md.'
		: ['MCP servers', ...lines, ...problems, mcp_usage].join('\n');
}

// One server's line after an action changed it.
const server_now = (session: McpSession, name: string) =>
	server_line(session.status().find((s) => s.name === name)!).slice(
		2,
	);

async function login(
	slot: McpSlot,
	name: string,
	panel: ExtensionContext['ui']['panel'],
	signal: AbortSignal,
) {
	const { session } = slot;
	session.check_sign_in(name);
	const title = `MCP sign-in · ${name}`;
	const finding = new AbortController();
	const cancel = new AbortController();
	const stopped = AbortSignal.any([signal, cancel.signal]);
	let page = '';

	// Esc cancels discovery. Replacing the busy panel with the redirect
	// field closes it too, but must not cancel the sign-in.
	void panel(
		{
			kind: 'busy',
			title,
			text: 'Finding the sign-in page…',
			footer: 'Esc cancel',
		},
		finding.signal,
	).then(() => {
		if (!finding.signal.aborted) cancel.abort();
	});

	try {
		await session.sign_in(name, {
			signal: stopped,
			open(url) {
				finding.abort();
				page = url;
				void slot.open_url(url);
			},
			// pi-mcp aborts this field when the loopback callback wins.
			paste: (waiting) =>
				panel(
					{
						kind: 'input',
						title,
						text: `Open this page to sign in:\n${page}`,
						detail:
							'If the browser runs on another machine (SSH), paste the address it ends on:',
						placeholder: 'http://127.0.0.1:…/callback?code=…',
						footer: 'Enter submit · Esc cancel',
					},
					waiting,
				),
		});

		return `Signed in · ${server_now(session, name)}. /mcp logout ${name} forgets it.`;
	} catch (error) {
		if (stopped.aborted || error instanceof McpSignInCancelledError)
			return 'Sign-in cancelled.';
		throw new Error(
			`${name} sign-in failed · ${error instanceof Error ? error.message : String(error)}`,
		);
	} finally {
		finding.abort();
	}
}

export async function mcp_command(
	args: string,
	slot: McpSlot | undefined,
	panel: ExtensionContext['ui']['panel'],
	signal: AbortSignal,
) {
	if (!slot) return 'MCP servers are not available here.';
	const { session } = slot;
	const [action = '', name = ''] = args.trim().split(/\s+/);

	if (!action) return mcp_report(session);

	if (!name) throw new Error(`Usage: ${mcp_usage}`);

	switch (action) {
		case 'reconnect':
			await session.reconnect(name);

			return server_now(session, name);
		case 'enable':
		case 'disable': {
			const path = await session.set_enabled(
				name,
				action === 'enable',
			);

			return `${server_now(session, name)} · saved in ${path}`;
		}

		case 'login':
			return login(slot, name, panel, signal);
		case 'logout':
			return (await session.sign_out(name))
				? `Removed the stored sign-in for ${name}. ${server_now(session, name)}`
				: `No sign-in was stored for ${name}.`;
		default:
			throw new Error(`Usage: ${mcp_usage}`);
	}
}
