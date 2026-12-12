// Responses and request helpers of the browser twin's server.
import type { Conversation } from '@svarness/core';
import {
	agent_ended_text,
	agent_unknown_text,
	slash_parts,
} from '@svarness/view';
import type { find_template } from './conversation-assets.ts';
import type { agents_of } from './routes/extension.ts';
import type { send_route } from './routes/index.ts';
import type { WebOptions } from './server.svelte.ts';
import {
	frame_document,
	template_error,
	type ViewBundles,
} from './views.ts';
import type { Action } from './wire/index.ts';
import { max_body, parse_action } from './wire/parse.ts';

const base_headers = {
	'cache-control': 'no-store',
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'no-referrer',
	'cross-origin-resource-policy': 'same-origin',
	'content-security-policy':
		"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function respond(
	body: BodyInit | null,
	status: number,
	type: string,
	extra: Record<string, string> = {},
) {
	return new Response(body, {
		status,
		headers: { ...base_headers, 'content-type': type, ...extra },
	});
}

export const text = (message: string, status: number) =>
	respond(message + '\n', status, 'text/plain; charset=utf-8');

export const json = (value: unknown, status = 200) =>
	respond(JSON.stringify(value), status, 'application/json');

export async function read_action(req: Request) {
	const type = (req.headers.get('content-type') ?? '')
		.split(';')[0]
		.trim()
		.toLowerCase();

	if (type !== 'application/json')
		return text('Content-Type must be application/json.', 415);

	if (Number(req.headers.get('content-length') ?? 0) > max_body)
		return text('Body too large.', 413);

	try {
		const raw = await req.text();

		if (raw.length > max_body) return text('Body too large.', 413);
		const parsed = parse_action(JSON.parse(raw));

		return parsed.ok ? parsed.action : text(parsed.error, 400);
	} catch {
		return text('Body must be JSON.', 400);
	}
}

export function route_response({
	body,
	status,
	type,
}: ReturnType<typeof send_route>) {
	return respond(body, status, type);
}

export async function view_response(
	bundles: ViewBundles,
	hash: string,
	kind: string,
	template: NonNullable<ReturnType<typeof find_template>>,
) {
	// Never trust that a stored template was checked.
	const invalid = template_error(template);

	if (invalid) return text(invalid.slice(0, 300), 422);
	let bundle: string;

	try {
		bundle = await bundles.get(hash, template);
	} catch (error) {
		return text(
			(error instanceof Error ? error.message : 'View build failed.')
				.split('\n')[0]
				.slice(0, 300),
			422,
		);
	}

	if (kind === 'js') return respond(bundle, 200, 'text/javascript');
	const frame = frame_document(bundle);

	return respond(frame.html, 200, 'text/html; charset=utf-8', {
		'content-security-policy': frame.csp,
	});
}

// The page's F2 settings use the terminal's setters.
export async function settings_response(
	settings: WebOptions['settings'],
	action: Extract<
		Action,
		{ action: 'set_approval' | 'set_activity' }
	>,
) {
	try {
		if (action.action === 'set_activity')
			settings.set('activity_display', action.value);
		else if (settings.set_approval)
			await settings.set_approval(action.key, action.value);
		else return text('Settings unavailable.', 409);

		return json({ ok: true });
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Not accepted.',
			409,
		);
	}
}

// Opens a saved session in the conversation the page shares with the terminal.
export function resume_saved_session(
	services: Pick<WebOptions['services'], 'resume_session'>,
	id: string,
	close: () => void,
) {
	if (!services.resume_session)
		return text('Resuming sessions is unavailable.', 409);

	try {
		services.resume_session(id);
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Not accepted.',
			409,
		);
	}

	close();

	return json({ ok: true });
}

// Agent actions never run against the coordinator. An ended agent has no
// live conversation: its saved session is resumed instead.
export function agent_action(
	port: ReturnType<typeof agents_of>,
	action: Extract<
		Action,
		{ action: 'agent_view' | 'agent_stop' | 'send' }
	>,
	open: (name?: string) => void,
) {
	const name = action.action === 'send' ? action.agent : action.name;

	if (action.action === 'agent_view' && !name) {
		open();

		return json({ ok: true });
	}

	const agent = name && port?.agent(name);

	if (!port || !name || !agent)
		return text(agent_unknown_text(name ?? ''), 404);

	try {
		if (action.action === 'send') {
			if (action.images?.length)
				return text('Agents take text only.', 400);
			port.send(name, action.text);

			return json({ ok: true, queued: false }, 202);
		}

		if (action.action === 'agent_stop') port.stop(name);
		else if (agent.ended) return text(agent_ended_text(name), 409);
		else open(name);
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Not accepted.',
			409,
		);
	}

	return json({ ok: true });
}

export function hide_saved_agent(
	port: ReturnType<typeof agents_of>,
	id: string,
	viewing: string | undefined,
	close: () => void,
) {
	const viewed = viewing && port?.agent(viewing)?.saved_id;

	if (!port?.hide?.(id))
		return text('Only visible ended agents can be hidden.', 409);

	if (viewed === id) close();

	return json({ ok: true });
}

// Runs a slash command the terminal lists for the page. A command that is
// not listed, or that throws, is a 409 with the sentence to show.
export async function command_response(
	commands: WebOptions['commands'],
	line: string,
	before?: number,
) {
	const { label } = slash_parts(line);

	// The server holds the page to the list; the terminal says why not.
	if (!commands?.list().some((c) => c.label === label))
		return text(
			commands?.refusal?.(line) ??
				`${label} runs in the terminal, not in the page.`,
			409,
		);

	try {
		return json({
			ok: true,
			outcome: await commands.run(line, before),
		});
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Command failed.',
			409,
		);
	}
}

// Applies a choice of a picker a command opened. Without commands from the
// terminal there is nothing to choose from; a refusal is a 409.
async function pick_response(
	commands: WebOptions['commands'],
	pick: string,
	id: string,
) {
	if (!commands) return text('The page has no commands.', 409);

	try {
		return json({ ok: true, outcome: await commands.pick(pick, id) });
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Choice failed.',
			409,
		);
	}
}

// Reverts the last turn's file changes; a failure is a 409 with its message.
export async function undo_response(chat: Conversation) {
	try {
		return json({ ok: true, ...(await chat.undo()) });
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Undo failed.',
			409,
		);
	}
}

// A slash command, or the choice of a list one opened.
export const command_action = (
	commands: WebOptions['commands'],
	action: Extract<Action, { action: 'command' | 'pick' }>,
) =>
	action.action === 'command'
		? command_response(commands, action.text, action.before)
		: pick_response(commands, action.pick, action.id);
