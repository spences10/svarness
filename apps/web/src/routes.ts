import {
	check_image,
	is_usage_scope,
	usage_scopes,
	usage_unavailable,
	type Conversation,
	type ImageAttachment,
	type UsageScope,
} from '@svarness/core';
import type { Action, UsageSummary } from './wire';

export type Routed = { status: number; type: string; body: string };

const plain = 'text/plain; charset=utf-8';

const fail = (message: string, status: number): Routed => ({
	status,
	type: plain,
	body: message + '\n',
});

// GET /api/usage?scope=session|workspace
export function usage_route(
	services: { usage(scope: UsageScope): UsageSummary },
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
// tool, so the guardrails denylist applies. Read-only; nothing is rendered or run.
export async function file_route(
	services: { read_file(path: string): Promise<string> },
	path: string | null,
): Promise<Routed> {
	if (!path) return fail('path is required.', 400);

	try {
		return {
			status: 200,
			type: plain,
			body: await services.read_file(path),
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
