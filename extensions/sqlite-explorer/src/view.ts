import type {
	ExtensionContext,
	ExtensionView,
	ViewContext,
	ViewNode,
} from 'svarness';
import {
	database_candidates,
	database_label,
	display_value,
	table_names,
	table_query,
	open_sqlite,
	query_database,
	type QueryResult,
	type SqliteDatabase,
} from './sqlite.ts';

type DatabaseEntry = {
	path: string;
	label: string;
};

type ExplorerState = {
	candidates: DatabaseEntry[];
	selected_path?: string;
	db?: SqliteDatabase;
	tables: string[];
	selected_table?: string;
	draft: string;
	result?: QueryResult;
	selected_row?: number;
	error?: string;
	status?: string;
};

function error_message(cause: unknown): string {
	return cause instanceof Error ? cause.message : String(cause);
}

function copy_row(result: QueryResult, index: number): string {
	const values = result.rows[index] ?? [];
	return [result.columns, values]
		.flat()
		.map(display_value)
		.join('\t');
}

function text(content: string, id?: string): ViewNode {
	return { type: 'text', id, content };
}

function button(
	label: string,
	on_press: () => void,
	id: string,
	selected = false,
): ViewNode {
	return { type: 'button', id, label, selected, on_press };
}

export function create_sqlite_view(
	cwd: string,
	explicit_path: string | undefined,
	ctx: Pick<ExtensionContext, 'ui'>,
): ExtensionView {
	const state: ExplorerState = {
		candidates: database_candidates(cwd, explicit_path).map((path) => ({
			path,
			label: database_label(path),
		})),
		tables: [],
		draft: '',
	};

	function close_database() {
		if (!state.db) return;
		try {
			state.db.close();
		} catch {
			// A database can already be closed after an interrupted query.
		}
		state.db = undefined;
	}

	function select_database(path: string, view?: ViewContext) {
		close_database();
		state.selected_path = path;
		state.tables = [];
		state.selected_table = undefined;
		state.result = undefined;
		state.selected_row = undefined;
		state.error = undefined;
		state.status = undefined;

		try {
			state.db = open_sqlite(path);
			state.tables = table_names(state.db);
			state.status = `${state.tables.length} table${state.tables.length === 1 ? '' : 's'}`;
		} catch (cause) {
			state.error = `Could not open ${path}: ${error_message(cause)}`;
		}
		view?.refresh();
	}

	async function run_sql(sql: string, view: ViewContext) {
		state.draft = sql;
		state.error = undefined;
		state.status = undefined;
		state.result = undefined;
		state.selected_row = undefined;
		if (!sql.trim()) {
			state.error = 'Enter SQL before running it.';
			view.refresh();
			return;
		}
		if (!state.db) {
			state.error = 'Select an open database first.';
			view.refresh();
			return;
		}

		try {
			state.result = query_database(state.db, sql);
			state.status = `${state.result.rows.length} row${state.result.rows.length === 1 ? '' : 's'}`;
		} catch (cause) {
			state.error = `SQL error: ${error_message(cause)}`;
		}
		view.refresh();
	}

	function database_panel(view: ViewContext): ViewNode {
		const children: ViewNode[] = [text('Databases', 'databases-title')];
		if (!state.candidates.length)
			children.push(text('No .db, .sqlite or .sqlite3 files found.'));
		for (const entry of state.candidates) {
			children.push(
				button(
					entry.label,
					() => select_database(entry.path, view),
					'db:' + entry.path,
					entry.path === state.selected_path,
				),
			);
			if (entry.path === state.selected_path) {
				children.push(text(entry.path));
				children.push(text('Tables', 'tables-title'));
				if (!state.tables.length) children.push(text('No tables.'));
				for (const table of state.tables)
					children.push(
						button(
							table,
							() => {
								state.selected_table = table;
								if (!state.draft.trim()) state.draft = table_query(table);
								view.refresh();
							},
							'table:' + entry.path + ':' + table,
							table === state.selected_table,
						),
					);
			}
		}
		return {
			type: 'scroll',
			id: 'database-list',
			width: '25%',
			children,
		};
	}

	function result_panel(): ViewNode {
		if (state.error)
			return {
				type: 'scroll',
				id: 'results',
				grow: 1,
				children: [text(state.error)],
			};
		if (!state.result)
			return {
				type: 'scroll',
				id: 'results',
				grow: 1,
				children: [text('Results appear after Ctrl+Enter.')],
			};

		const { columns, rows } = state.result;
		const children: ViewNode[] = [
			text(`${state.status ?? `${rows.length} rows`} · ${columns.length} columns`),
		];
		if (!rows.length) children.push(text('No rows.'));
		else {
			children.push(text(columns.map(display_value).join(' | ')));
			rows.forEach((row, index) =>
				children.push(
					button(
						row.map(display_value).join(' | '),
						() => {
							state.selected_row = index;
						},
						'row:' + index,
						state.selected_row === index,
					),
				),
			);
		}
		return { type: 'scroll', id: 'results', grow: 1, children };
	}

	function hints(): ViewNode {
		return {
			type: 'box',
			width: '22%',
			border: ['left'],
			padding: 1,
			children: [
				text('Keys'),
				text('Ctrl+Enter  Run SQL'),
				text('Tab / Shift+Tab  Focus'),
				text('Ctrl+C  Copy selected row'),
				text('Esc  Close (draft kept)'),
			],
		};
	}

	return {
		title: 'SQLite Explorer',
		tab_title: state.selected_path
			? `SQLite: ${database_label(state.selected_path)}`
			: 'SQLite Explorer',
		mount(view) {
			if (state.candidates[0]) select_database(state.candidates[0].path, view);
			return close_database;
		},
		on_key(key, view) {
			if (key.kind !== 'press' || !key.ctrl || key.name !== 'c') return;
			if (state.result && state.selected_row !== undefined) {
				void ctx.ui.copy_text?.(copy_row(state.result, state.selected_row));
				return true;
			}
			return true;
		},
		render(view) {
			const editor: ViewNode = {
				type: 'composer',
				id: 'sql-editor',
				title: 'SQL',
				multiline: true,
				submit_key: 'ctrl+enter',
				value: state.draft,
				placeholder: 'Write SQL; Ctrl+Enter runs it',
				on_input(value) {
					state.draft = value;
				},
				on_submit(value) {
					return run_sql(value, view);
				},
			};
			return {
				type: 'row',
				gap: 1,
				children: [
					database_panel(view),
					{
						type: 'column',
						grow: 1,
						children: [editor, result_panel()],
					},
					hints(),
				],
			};
		},
	};
}
