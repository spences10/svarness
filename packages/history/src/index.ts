import {
	max_output_chars,
	max_template_bytes,
	max_view_data_bytes,
	type ChangeStatus,
	type ChatMessage,
	type CheckResult,
	type CommandRun,
	type FileChange,
	type ImageAttachment,
	type PinnedWidget,
	type Thinking,
	type ViewRecord,
	type WidgetRecord,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import { apply_schema, read_sql } from '@svarness/sqlite';
import { open_agents } from './agents.ts';
import { migrations } from './migrations.ts';
import { open_model_selection } from './model-selection.ts';
import { open_pins } from './pins.ts';
import { open_search, type SessionSummary } from './search.ts';
import { open_titles, title_of, type Title } from './titles.ts';

const history_schema = read_sql(
	new URL('./schema.sql', import.meta.url),
);

export type { AgentSummary } from './agents.ts';

export type { SavedModel } from './model-selection.ts';

export {
	expired_sessions,
	history_counts,
	trim_undo_data,
	type SessionRef,
} from './retention.ts';

export type { MessageHit } from './search.ts';

export { clean_title, type TitleSource } from './titles.ts';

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

type Parts = Pick<
	ChatMessage,
	| 'images'
	| 'commands'
	| 'delivery'
	| 'compaction'
	| 'tool_context'
	| 'saved_request'
> & {
	changes?: StoredChange[];
	check?: CheckResult;
	widgets?: StoredWidget[];
	views?: ViewRecord[];
	thinking?: Thinking;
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

function stored_view({ name, template, data, error }: ViewRecord) {
	const json = JSON.stringify(data ?? null);

	if (
		typeof template !== 'string' ||
		Buffer.byteLength(template) > max_template_bytes ||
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

// Keep output for commands run here, not for a teammate's report.
function stored_command(run: CommandRun): CommandRun {
	return { ...run, output: run.output.slice(-max_output_chars) };
}

function stored_user_command(run: CommandRun): CommandRun {
	if (run.bang) return stored_command(run);
	const { command, status, exit_code, tool } = run;

	return { command, status, exit_code, tool, cwd: '', output: '' };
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
	delivery,
	compaction,
	tool_context,
	saved_request,
}: ChatMessage) {
	const parts: Parts = {};

	if (role === 'user') {
		if (commands?.length)
			parts.commands = commands.map(stored_user_command);

		if (images?.length) parts.images = images.map(stored_image);

		if (compaction) parts.compaction = compaction;

		if (delivery) parts.delivery = delivery;

		return Object.keys(parts).length ? JSON.stringify(parts) : null;
	}

	if (tool_context) parts.tool_context = tool_context;

	if (saved_request) parts.saved_request = saved_request;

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

	if (commands?.length) parts.commands = commands.map(stored_command);

	return Object.keys(parts).length ? JSON.stringify(parts) : null;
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

	if (parts.delivery) message.delivery = parts.delivery;

	if (parts.compaction) message.compaction = parts.compaction;

	if (parts.tool_context) message.tool_context = parts.tool_context;

	if (parts.saved_request)
		message.saved_request = parts.saved_request;

	return message;
}

export function open_history(db: Database) {
	apply_schema(db, 'history', 9, history_schema, migrations);

	// Preserve save order when timestamps tie, without REPLACE cascading to turns.
	const titles = open_titles(db);
	const pins = open_pins(db);
	const finder = open_search(db);

	const read_pins = db.prepare<
		{ pins_json: string | null },
		[string, string]
	>('SELECT pins_json FROM sessions WHERE workspace = ? AND id = ?');

	const exists = db.prepare(
		'SELECT 1 FROM sessions WHERE workspace = ? AND id = ?',
	);

	const add_branch = db.prepare(
		`INSERT INTO sessions (workspace, id, title, updated, parent_id, parent_turn, provider, model, thinking)
		SELECT workspace, ?, ?, ?, id, ?, provider, model, thinking FROM sessions WHERE workspace = ? AND id = ?`,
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
			title: Title,
			transcript: ChatMessage[],
		) => {
			titles.put(workspace, id, title, Date.now());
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
					turn = new_turn.run(workspace, id, ++turn_ordinal).rowid;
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

		// A name that is not derived outlives the message the title first came
		// from; only a derived title follows the transcript.
		persist(
			workspace,
			id,
			titles.for_save(workspace, id, transcript),
			transcript,
		);
	};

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
			add_branch.run(id, title, Date.now(), turn, workspace, from);
			save(workspace, id, messages);
		},
	);

	const agents = open_agents(db, save);

	return {
		save,
		selection: open_model_selection(db),
		// Agent sessions belong to their coordinator and do not appear in `list`.
		save_agent: agents.save,
		saved_agent: agents.identity,
		hide_agent: agents.hide,
		agents: agents.list,
		// Deletes a session with its agents. True when it existed.
		remove: agents.remove,
		// A saved name persists across turns; batch reads omit derived titles.
		set_title: titles.set,
		title: titles.get,
		names: titles.names,
		// The widgets pinned in a session. Needs the session to be saved first.
		save_pins: pins.save,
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
		branch: fork,
		list(workspace: string, query = ''): SessionSummary[] {
			const needle = query.trim();

			if (!needle) return finder.recent(workspace);

			return finder.sessions(workspace, needle);
		},
		// Messages in other sessions of the workspace that match the words,
		// each with an excerpt, best match first.
		search_messages: finder.search_messages,
		// User prompts from other sessions in the workspace, oldest first.
		prompts: finder.user_prompts,
		prompt_context: finder.prompt_context,
		assistant_text: finder.assistant_text,
		load(workspace: string, id: string): ChatMessage[] | undefined {
			const found = rows.all(workspace, id);

			if (found.length || exists.get(workspace, id))
				return found.map(restored_message);

			return undefined;
		},
	};
}
