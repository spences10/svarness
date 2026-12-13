import {
	check_image,
	is_usage_scope,
	usage_scopes,
	usage_unavailable,
	type Conversation,
	type ImageAttachment,
	type ObservabilityReports,
	type UsageScope,
} from '@svarness/core';
import type { EndedAgent, MentionSource } from '@svarness/view';
import type {
	Action,
	ContextBreakdown,
	UsageSummary,
} from '../wire/index.ts';
import { archive_route, type ArchiveServices } from './history.ts';
import {
	is_observability_path,
	observability_route,
} from './observability.ts';
import { trace_route, type TraceServices } from './trace.ts';

export type Routed = { status: number; type: string; body: string };

const plain = 'text/plain; charset=utf-8';

const fail = (message: string, status: number): Routed => ({
	status,
	type: plain,
	body: message + '\n',
});

// What the page may ask the terminal's services for.
export type WebServices = TraceServices &
	ArchiveServices & {
		usage(scope: UsageScope): UsageSummary;
		// The current session's title, or ''. Reactive in the terminal.
		session_name?(): string;
		save_error?(): string | undefined;
		// The parent session's id while a saved agent session is resumed.
		agent_parent?(): string | undefined;
		saved_agent_name?(): string | undefined;
		peer_notice?(): string;
		// The chosen model's name, for the header: the terminal's label.
		model_name?(): string;
		// The svarness version, for the splash.
		version?(): string;
		// A workspace file's text, through the same read tool the model uses.
		read_file(path: string, signal?: AbortSignal): Promise<string>;
		list_files?: MentionSource['list_files'];
		// What filled the last request's context. Absent in the offline demo.
		context_breakdown?(): ContextBreakdown | undefined;
		// Aggregates over the observability log. Absent when it is not recorded.
		observability?: ObservabilityReports;
		// The resumed session's agents, ended and read-only. Absent in the demo.
		ended_agents?(): readonly EndedAgent[];
		// Opens a saved session, ending the one in the conversation.
		resume_session?(id: string): void;
	};

// GET /api/context: the breakdown, or null before the first request.
export function context_route(services: WebServices): Routed {
	return {
		status: 200,
		type: 'application/json',
		body: JSON.stringify(services.context_breakdown?.() ?? null),
	};
}

// GET /api/usage?scope=session|workspace
export function usage_route(
	services: Pick<WebServices, 'usage'>,
	scope: string | null,
): Routed {
	const chosen = scope ?? 'session';

	if (!is_usage_scope(chosen))
		return fail(`scope must be ${usage_scopes.join(' or ')}.`, 400);

	try {
		return {
			status: 200,
			type: 'application/json',
			body: JSON.stringify(services.usage(chosen)),
		};
	} catch {
		return fail(usage_unavailable, 503);
	}
}

// GET /file?path=: a workspace file as plain text, read through the model's read
// tool. Read-only; nothing is rendered or run.
export async function file_route(
	services: Pick<WebServices, 'read_file'>,
	path: string | null,
	signal?: AbortSignal,
): Promise<Routed> {
	if (!path) return fail('path is required.', 400);

	try {
		return {
			status: 200,
			type: plain,
			body: await services.read_file(path, signal),
		};
	} catch (error) {
		return fail(
			error instanceof Error
				? error.message
				: 'Cannot read this file.',
			404,
		);
	}
}

// The paths api_route answers.
export const api_paths: readonly string[] = [
	'/api/history',
	'/api/observability/overview',
	'/api/observability/sessions',
	'/api/observability/tools',
	'/api/trace',
	'/api/trace/span',
	'/api/context',
	'/api/usage',
	'/api/mentions',
	'/file',
];

// GET /api_paths: what the page reads from the services.
export async function api_route(
	services: WebServices,
	url: URL,
	signal = new AbortController().signal,
): Promise<Routed> {
	const get = (name: string) => url.searchParams.get(name);

	if (url.pathname === '/api/mentions' && services.list_files) {
		try {
			const result = await services.list_files(
				get('directory') || '.',
				signal,
			);

			return {
				status: 200,
				type: 'application/json',
				body: JSON.stringify(result),
			};
		} catch {
			return fail('Cannot list this directory.', 404);
		}
	}

	if (url.pathname === '/api/history')
		return archive_route(services, url);

	if (url.pathname === '/file')
		return file_route(services, get('path'), signal);

	if (is_observability_path(url.pathname))
		return observability_route(services.observability, url);

	if (url.pathname === '/api/context') return context_route(services);

	if (url.pathname.startsWith('/api/trace'))
		return trace_route(services, url);

	if (url.pathname === '/api/usage')
		return usage_route(services, get('scope'));

	return fail('Not found.', 404);
}

export function cookie_value(header: string | null, name: string) {
	for (const part of (header ?? '').split(';')) {
		const [key, ...rest] = part.trim().split('=');

		if (key === name) return rest.join('=');
	}

	return null;
}

// POST /action send: sends now when idle; during a turn it waits in the
// queue, or with steer joins the turn at its next tool step.
export function send_route(
	chat: Conversation,
	action: Extract<Action, { action: 'send' }>,
): Routed {
	const images: ImageAttachment[] = [];

	for (const upload of action.images ?? []) {
		const checked = check_image(upload);

		if (!checked.ok) return fail(checked.error, 400);
		images.push(checked.image);
	}

	// An edited item goes back to its place in the queue.
	if (chat.phase === 'idle' && action.before === undefined)
		chat.send(action.text, images).catch(() => {});
	else
		chat.enqueue(
			action.text,
			images,
			action.steer ? 'steer' : 'message',
			action.before,
		);

	return {
		status: 202,
		type: 'application/json',
		body: JSON.stringify({ ok: true, queued: chat.phase !== 'idle' }),
	};
}

// POST /action unqueue: takes a queued item out and returns its text and
// images, so the page can edit it.
export function unqueue_route(
	chat: Conversation,
	{ id }: { id: number },
): Routed {
	const item = chat.queue.take(id);

	if (!item) return fail(`Nothing queued as ${id}.`, 409);

	return {
		status: 200,
		type: 'application/json',
		body: JSON.stringify({
			ok: true,
			text: item.text,
			before: item.before,
			images: item.images.map(({ name, mime, data }) => ({
				name,
				mime,
				data,
			})),
		}),
	};
}
