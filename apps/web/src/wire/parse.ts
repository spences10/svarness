// Parsing what the page asks for. The server rejects anything that is not
// exactly an Action; no runtime dependencies beyond the shared limits.
import {
	image_too_many,
	max_attachment_bytes,
	max_images,
} from '@svarness/core/image-limits';
import {
	activity_field,
	approval_field,
	reduce_motion_field,
} from '@svarness/view';
import type { Action, UploadImage } from './index.ts';

export const max_text = 100_000;
export const max_name = 255;

// Room for max_images base64 images at the size limit, plus the text (a
// character escapes to at most six bytes of JSON).
export const max_body =
	Math.ceil((max_images * max_attachment_bytes * 4) / 3) +
	max_text * 6;

const no_args = new Set(['stop', 'refresh_approvals', 'undo']);

type ParsedAction =
	| { ok: true; action: Action }
	| { ok: false; error: string };

// The first field of the body that is not in `allowed`.
const extra = (record: Record<string, unknown>, allowed: string[]) =>
	Object.keys(record).find((k) => !allowed.includes(k));

// A send: text, and optionally images, a place in the queue or an agent.
function parse_send(record: Record<string, unknown>): ParsedAction {
	const bad = extra(record, [
		'action',
		'text',
		'images',
		'steer',
		'before',
		'agent',
	]);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { text, images, steer, before, agent } = record;

	if (
		agent !== undefined &&
		(typeof agent !== 'string' || !agent_name(agent))
	)
		return { ok: false, error: 'agent must be a name.' };

	if (typeof text !== 'string' || !text.trim())
		return { ok: false, error: 'text must be a non-empty string.' };

	if (text.length > max_text)
		return { ok: false, error: 'text is too long.' };

	if (steer !== undefined && typeof steer !== 'boolean')
		return { ok: false, error: 'steer must be a boolean.' };

	if (before !== undefined && !positive_id(before))
		return {
			ok: false,
			error: 'before must be a positive integer.',
		};
	const uploads = parse_images(images);

	if (typeof uploads === 'string')
		return { ok: false, error: uploads };

	return {
		ok: true,
		action: {
			action: 'send',
			text,
			...(uploads && { images: uploads }),
			...(steer && { steer }),
			...(typeof before === 'number' && { before }),
			...(typeof agent === 'string' && { agent }),
		},
	};
}

// A slash command: its text starts with / and is trimmed.
function parse_command(
	record: Record<string, unknown>,
): ParsedAction {
	const bad = extra(record, ['action', 'text']);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { text } = record;

	if (
		typeof text !== 'string' ||
		!text.startsWith('/') ||
		text !== text.trim()
	)
		return {
			ok: false,
			error: 'text must be a command starting with /.',
		};

	if (text.length > max_text)
		return { ok: false, error: 'text is too long.' };

	return { ok: true, action: { action: 'command', text } };
}

// A choice of a picker: the picker's name and the id of the row.
function parse_pick(record: Record<string, unknown>): ParsedAction {
	const bad = extra(record, ['action', 'pick', 'id']);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { pick, id } = record;

	if (
		typeof pick !== 'string' ||
		!/^[a-z][a-z-]{0,31}$/.test(pick) ||
		typeof id !== 'string' ||
		!id ||
		id.length > max_name
	)
		return {
			ok: false,
			error: 'Expected a picker name and a row id.',
		};

	return { ok: true, action: { action: 'pick', pick, id } };
}

// Opening an agent's conversation, or stopping the agent.
function parse_agent_action(
	name: 'agent_view' | 'agent_stop',
	record: Record<string, unknown>,
): ParsedAction {
	const bad = extra(record, ['action', 'name']);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { name: agent } = record;

	if (agent === undefined && name === 'agent_view')
		return { ok: true, action: { action: name } };

	if (typeof agent !== 'string' || !agent_name(agent))
		return { ok: false, error: 'name must be a name.' };

	return { ok: true, action: { action: name, name: agent } };
}

// Strict: unknown actions, unknown or mistyped fields and oversized text are
// all rejected, never coerced.
export function parse_action(body: unknown): ParsedAction {
	if (!body || typeof body !== 'object' || Array.isArray(body))
		return { ok: false, error: 'Body must be a JSON object.' };
	const record = body as Record<string, unknown>;
	const name = record.action;

	if (name === 'send') return parse_send(record);

	if (name === 'command') return parse_command(record);

	if (name === 'pick') return parse_pick(record);

	if (name === 'set_activity' || name === 'set_reduce_motion') {
		const value = record.value;

		const field =
			name === 'set_activity' ? activity_field : reduce_motion_field;

		if (
			extra(record, ['action', 'value']) ||
			typeof value !== 'string' ||
			!field.options.some((o) => o.value === value)
		)
			return { ok: false, error: `Unknown ${field.label} setting.` };

		return { ok: true, action: { action: name, value } };
	}

	if (name === 'set_approval') {
		const field =
			typeof record.key === 'string'
				? approval_field(record.key)
				: undefined;

		const value = record.value;

		if (
			extra(record, ['action', 'key', 'value']) ||
			!field ||
			typeof value !== 'string' ||
			!field.options.some((o) => o.value === value)
		)
			return {
				ok: false,
				error: 'Unknown approval setting or value.',
			};

		return {
			ok: true,
			action: { action: name, key: field.key, value },
		};
	}

	if (name === 'agent_view' || name === 'agent_stop')
		return parse_agent_action(name, record);

	if (name === 'agent_hide' || name === 'resume') {
		const { id } = record;

		if (
			extra(record, ['action', 'id']) ||
			typeof id !== 'string' ||
			!agent_name(id)
		)
			return {
				ok: false,
				error: 'Expected a saved agent session id.',
			};

		return { ok: true, action: { action: name, id } };
	}

	if (name === 'unwatch' || name === 'pin' || name === 'unqueue') {
		const bad = extra(record, ['action', 'id']);

		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		const { id } = record;

		if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1)
			return { ok: false, error: 'id must be a positive integer.' };

		return { ok: true, action: { action: name, id } };
	}

	if (typeof name === 'string' && no_args.has(name)) {
		const bad = extra(record, ['action']);

		if (bad) return { ok: false, error: `Unknown field "${bad}".` };

		return {
			ok: true,
			action: { action: name } as Action,
		};
	}

	return { ok: false, error: 'Unknown action.' };
}

const agent_name = (name: string) =>
	!!name.trim() && name.length <= max_name;

const positive_id = (id: unknown) =>
	typeof id === 'number' && Number.isSafeInteger(id) && id >= 1;

// The uploads of a send, or why they are refused.
function parse_images(
	images: unknown,
): UploadImage[] | undefined | string {
	if (images === undefined) return undefined;

	if (!Array.isArray(images)) return 'images must be an array.';

	if (images.length > max_images) return image_too_many;
	const uploads: UploadImage[] = [];

	for (const item of images) {
		const fields =
			item && typeof item === 'object' && !Array.isArray(item)
				? (item as Record<string, unknown>)
				: undefined;

		if (
			!fields ||
			Object.keys(fields).some(
				(k) => k !== 'name' && k !== 'mime' && k !== 'data',
			) ||
			typeof fields.name !== 'string' ||
			!fields.name ||
			fields.name.length > max_name ||
			typeof fields.mime !== 'string' ||
			typeof fields.data !== 'string'
		)
			return 'Each image needs a name, mime and data string.';
		uploads.push({
			name: fields.name,
			mime: fields.mime,
			data: fields.data,
		});
	}

	return uploads;
}
