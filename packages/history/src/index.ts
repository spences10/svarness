// Inlined as text, so the schema ships inside a bundle.
import {
	command_tail,
	type ChangeStatus,
	type ChatMessage,
	type CheckResult,
	type CommandRun,
	type FileChange,
	type ImageAttachment,
	type Thinking,
	type PinnedWidget,
	type ViewRecord,
	type WidgetRecord,
} from '@svarness/core';
import { apply_schema } from '@svarness/sqlite';
import type { Database } from 'bun:sqlite';
import { migrations } from './migrations';
import schema from './schema.sql' with { type: 'text' };

type SessionSummary = {
	id: string;
	title: string;
	updated: number;
	parent_id: string | null;
	parent_turn: number | null;
};

type StoredMessage = ChatMessage & {
	parts_json: string | null;
	turn_id: number;
	turn_ordinal: number;
	ordinal: number;
};

export type History = ReturnType<typeof open_history>;

function starts_turn(role: ChatMessage['role'], has_turn: boolean) {
	return !has_turn || role === 'user';
}

// A change whose before and after together exceed this keeps only its path and status.
export const max_diff_bytes = 256 * 1024;

type StoredChange = {
	path: string;
	status: ChangeStatus;
	created: boolean;
	error?: string;
	// Absent when the diff was too large to keep.
	before?: string;
	after?: string;
};

type StoredWidget = Omit<WidgetRecord, 'live'>;

type Parts = {
	changes?: StoredChange[];
	check?: CheckResult;
	widgets?: StoredWidget[];
	views?: ViewRecord[];
	images?: ImageAttachment[];
	thinking?: Thinking;
	commands?: CommandRun[];
};

// An image larger than this keeps only its name, type and size.
export const max_image_bytes = 1024 * 1024;

function stored_image({
	name,
	mime,
	data,
	bytes,
	omitted,
}: ImageAttachment) {
	const kept = !omitted && bytes <= max_image_bytes;

	return kept
		? { name, mime, data, bytes }
		: { name, mime, data: '', bytes, omitted: true };
}

// A view whose template or data exceeds these keeps only its name and an error.
export const max_view_template_bytes = 8 * 1024;
export const max_view_data_bytes = 64 * 1024;

function stored_view({ name, template, data, error }: ViewRecord) {
	const json = JSON.stringify(data ?? null);

	if (
		typeof template !== 'string' ||
		Buffer.byteLength(template) > max_view_template_bytes ||
		Buffer.byteLength(json) > max_view_data_bytes
	)
		return {
			name,
			template: '',
			data: null,
			error: 'View too large to keep.',
		};
	const view: ViewRecord = { name, template, data: JSON.parse(json) };

	if (error !== undefined) view.error = error;

	return view;
}

function displayed_message({ role, text }: ChatMessage): ChatMessage {
	if (
		(role !== 'assistant' && role !== 'user') ||
		typeof text !== 'string'
	) {
		throw new Error('Invalid transcript message');
	}

	return { role, text };
}

function title_of(messages: readonly ChatMessage[]) {
	const first =
		messages.find(({ role }) => role === 'user') ?? messages[0];

	return (
		first.text
			.trim()
			.replace(/\s+/gu, ' ')
			.match(/^.{0,80}/u)![0] || 'Untitled'
	);
}

function parts_of({
	role,
	changes,
	check,
	widgets,
	views,
	images,
	thinking,
	commands,
}: ChatMessage) {
	if (role === 'user' && images?.length)
		return JSON.stringify({ images: images.map(stored_image) });

	if (
		role !== 'assistant' ||
		(!changes?.length &&
			!check &&
			!widgets?.length &&
			!views?.length &&
			!commands?.length &&
			!thinking)
	)
		return null;
	const parts: Parts = {};

	if (thinking)
		parts.thinking = {
			text: thinking.text,
			started_at: thinking.started_at,
			...(thinking.ms !== undefined && { ms: thinking.ms }),
		};

	if (changes?.length)
		parts.changes = changes.map((c) => {
			const stored: StoredChange = {
				path: c.path,
				status: c.status,
				created: c.before === null,
			};

			if (c.error !== undefined) stored.error = c.error;

			const size =
				Buffer.byteLength(c.before ?? '') +
				Buffer.byteLength(c.after);

			if (size <= max_diff_bytes && !c.omitted) {
				stored.before = c.before ?? undefined;
				stored.after = c.after;
			}

			return stored;
		});

	if (check)
		parts.check = {
			command: check.command,
			exitCode: check.exitCode,
			output: check.output,
		};

	if (widgets?.length)
		parts.widgets = widgets.map((w) => ({
			id: w.id,
			source: w.source,
			args: w.args,
			value: w.value,
			updated_at: w.updated_at,
		}));

	if (views?.length) parts.views = views.map(stored_view);

	if (commands?.length)
		parts.commands = commands.map((c) => ({
			...c,
			output: c.output.slice(-command_tail),
		}));

	return JSON.stringify(parts);
}

// What a stored change replaced: nothing for a created file.
function stored_before(
	c: { before?: string | null; created?: boolean },
	kept: boolean,
) {
	if (kept) return c.before ?? null;

	return c.created ? null : '';
}

function restored_message(row: StoredMessage): ChatMessage {
	const message = displayed_message(row);

	if (!row.parts_json) return message;
	const parts = JSON.parse(row.parts_json) as Parts;

	if (parts.changes)
		message.changes = parts.changes.map((c): FileChange => {
			const kept = c.after !== undefined;

			return {
				path: c.path,
				status: c.status,
				before: stored_before(c, kept),
				after: kept ? c.after! : '',
				...(c.error !== undefined && { error: c.error }),
				...(!kept && { omitted: true }),
			};
		});

	if (parts.check) message.check = parts.check;

	if (parts.widgets)
		message.widgets = parts.widgets.map((w) => ({
			...w,
			live: false,
		}));

	if (parts.views) message.views = parts.views;

	if (parts.images) message.images = parts.images;

	if (parts.thinking) message.thinking = parts.thinking;

	if (parts.commands) message.commands = parts.commands;

	return message;
}

export function open_history(db: Database) {
	apply_schema(db, 'history', 4, schema, migrations);

	// Preserve save order when timestamps tie, without REPLACE cascading to turns.
	const upsert =
		db.prepare(`INSERT INTO sessions (workspace, id, title, updated)
		VALUES (?, ?, ?, ?) ON CONFLICT(workspace, id) DO UPDATE SET
		rowid = excluded.rowid, title = excluded.title, updated = excluded.updated`);

	const recent = db.prepare<
		SessionSummary,
		[string]
	>(`SELECT id, title, updated, parent_id, parent_turn
		FROM sessions WHERE workspace = ? ORDER BY updated DESC, rowid DESC LIMIT 100`);

	const user_prompts = db.prepare<
		{ text: string },
		[string, string, number]
	>(`SELECT m.text FROM messages m
		JOIN turns t ON t.id = m.turn_id
		JOIN sessions s ON s.workspace = t.workspace AND s.id = t.session_id
		WHERE t.workspace = ? AND t.session_id <> ? AND m.role = 'user'
		ORDER BY s.updated DESC, s.rowid DESC, t.ordinal DESC, m.ordinal DESC
		LIMIT ?`);

	const search = db.prepare<
		SessionSummary,
		[string, string, string, string]
	>(`
		SELECT id, title, updated, parent_id, parent_turn FROM sessions WHERE workspace = ? AND (
			instr(lower(title), lower(?)) > 0 OR id IN (
				SELECT t.session_id FROM message_fts
				JOIN messages m ON m.id = message_fts.rowid
				JOIN turns t ON t.id = m.turn_id
				WHERE t.workspace = ? AND message_fts MATCH ?
			)
		) ORDER BY updated DESC, rowid DESC LIMIT 100`);

	const exists = db.prepare(
		'SELECT 1 FROM sessions WHERE workspace = ? AND id = ?',
	);

	const add_branch = db.prepare(
		`INSERT INTO sessions (workspace, id, title, updated, parent_id, parent_turn)
		VALUES (?, ?, ?, ?, ?, ?)`,
	);

	const rows = db.prepare<StoredMessage, [string, string]>(`
		SELECT t.id AS turn_id, t.ordinal AS turn_ordinal, m.ordinal, m.role, m.text, m.parts_json
		FROM turns t JOIN messages m ON m.turn_id = t.id
		WHERE t.workspace = ? AND t.session_id = ? ORDER BY t.ordinal, m.ordinal`);

	const trim_turns = db.prepare(
		'DELETE FROM turns WHERE workspace = ? AND session_id = ? AND ordinal > ?',
	);

	const trim_messages = db.prepare(
		'DELETE FROM messages WHERE turn_id = ? AND ordinal > ?',
	);

	const new_turn = db.prepare(
		'INSERT INTO turns (workspace, session_id, ordinal) VALUES (?, ?, ?)',
	);

	const new_message = db.prepare(
		'INSERT INTO messages (turn_id, ordinal, role, text, parts_json) VALUES (?, ?, ?, ?, ?)',
	);

	const persist = db.transaction(
		(
			workspace: string,
			id: string,
			title: string,
			transcript: ChatMessage[],
		) => {
			upsert.run(workspace, id, title, Date.now());
			const previous = rows.all(workspace, id);
			let i = 0;

			while (
				i < previous.length &&
				i < transcript.length &&
				previous[i].role === transcript[i].role &&
				previous[i].text === transcript[i].text &&
				previous[i].parts_json === parts_of(transcript[i])
			)
				i++;
			// A replacement snapshot discards only the diverging suffix. An append
			// does not write any existing turn, message, or FTS entry.
			const last = previous[i - 1];
			let turn = last?.turn_id;
			let turn_ordinal = last?.turn_ordinal ?? -1;
			let ordinal = last?.ordinal ?? -1;

			if (i < previous.length) {
				trim_turns.run(workspace, id, turn_ordinal);

				if (last) trim_messages.run(last.turn_id, ordinal);
			}

			for (; i < transcript.length; i++) {
				const { role, text } = transcript[i];
				const parts = parts_of(transcript[i]);

				if (starts_turn(role, turn !== undefined)) {
					turn = Number(
						new_turn.run(workspace, id, ++turn_ordinal)
							.lastInsertRowid,
					);
					ordinal = -1;
				}

				new_message.run(turn, ++ordinal, role, text, parts);
			}
		},
	);

	const save = (
		workspace: string,
		id: string,
		messages: readonly ChatMessage[],
	) => {
		if (!messages.length) return;

		// parts_of keeps only the parts it knows.
		const transcript = messages.map((m) => ({
			...m,
			...displayed_message(m),
		}));

		persist(workspace, id, title_of(transcript), transcript);
	};

	const write_pins = db.prepare(
		'UPDATE sessions SET pins_json = ? WHERE workspace = ? AND id = ?',
	);

	const read_pins = db.prepare<
		{ pins_json: string | null },
		[string, string]
	>('SELECT pins_json FROM sessions WHERE workspace = ? AND id = ?');

	const fork = db.transaction(
		(
			workspace: string,
			from: string,
			turn: number,
			id: string,
			messages: readonly ChatMessage[],
		) => {
			if (!exists.get(workspace, from))
				throw new Error('Session to branch from not found.');

			if (exists.get(workspace, id))
				throw new Error('Session already exists.');

			if (!Number.isInteger(turn) || turn < 0)
				throw new Error('Invalid turn to branch from.');
			const title = messages.length ? title_of(messages) : 'Untitled';
			add_branch.run(workspace, id, title, Date.now(), from, turn);
			save(workspace, id, messages);
		},
	);

	return {
		save,
		// The widgets pinned in a session. Needs the session to be saved first.
		save_pins(
			workspace: string,
			id: string,
			pins: readonly PinnedWidget[],
		) {
			write_pins.run(
				pins.length ? JSON.stringify(pins) : null,
				workspace,
				id,
			);
		},
		load_pins(workspace: string, id: string): PinnedWidget[] {
			const json = read_pins.get(workspace, id)?.pins_json;

			if (!json) return [];

			try {
				const pins = JSON.parse(json) as PinnedWidget[];

				return Array.isArray(pins)
					? pins.filter(
							(p) =>
								typeof p?.source === 'string' &&
								p.args &&
								typeof p.args === 'object',
						)
					: [];
			} catch {
				return [];
			}
		},
		// A new session that starts from `messages`, remembering where it came from.
		branch(
			workspace: string,
			from_session_id: string,
			turn_index: number,
			new_id: string,
			messages: readonly ChatMessage[],
		): void {
			fork(workspace, from_session_id, turn_index, new_id, messages);
		},
		list(workspace: string, query = ''): SessionSummary[] {
			const needle = query.trim();

			if (!needle) return recent.all(workspace);
			const words = needle.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

			const expression =
				words.map((w) => `"${w}"*`).join(' AND ') || '""';

			return search.all(workspace, needle, workspace, expression);
		},
		// User prompts from other sessions in the workspace, oldest first.
		prompts(
			workspace: string,
			except_session: string,
			limit = 200,
		): string[] {
			return user_prompts
				.all(workspace, except_session, limit)
				.map((row) => row.text)
				.reverse();
		},
		load(workspace: string, id: string): ChatMessage[] | undefined {
			const found = rows.all(workspace, id);

			if (found.length || exists.get(workspace, id))
				return found.map(restored_message);

			return undefined;
		},
	};
}
