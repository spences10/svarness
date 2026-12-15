// The rows of the settings panel (panel.svelte): which show in
// each of its panels and under a filter, and the key hint for one.
import type { ExtensionChoiceRow } from './extension-choices.svelte.ts';
import {
	mcp_row,
	server_row,
	type McpServerRow,
} from './mcp-fields.ts';
import { sandbox_fields, sandbox_row } from './sandbox-fields.ts';
import {
	extensions_section,
	section_of,
	settings_sections,
} from './sections.ts';
import {
	fields,
	type Field,
	type Settings,
} from './settings.svelte.ts';
import { row_hint } from './storage-fields.ts';

const default_row = {
	kind: 'action',
	key: 'model_default',
	label: 'Save as default',
	hint: 'Save this session’s provider, model and thinking level for new sessions.',
} as const;

const role_row = {
	kind: 'file',
	key: 'role',
	label: 'Personal role',
	hint: 'Open your role.md. You can also ask the agent to change your role.',
} as const;

// The heading of a section of the first screen. Enter or Left / Right
// folds it; its rows stay out of the list while it is folded. Unfolding
// one folds the one that was open (section-folds.svelte.ts).
export type SectionRow = {
	kind: 'heading';
	key: string;
	label: string;
	hint: string;
	id: string;
	count: number;
};

export type SettingsRow =
	| SectionRow
	| ExtensionChoiceRow
	| typeof role_row
	| typeof default_row
	| Field
	| typeof sandbox_row
	| typeof mcp_row
	| McpServerRow;

export type SettingsSection = 'sandbox' | 'mcp' | undefined;

const widest_label = Math.max(
	...fields.map((f) => f.label.length),
	...settings_sections.map((s) => s.title.length + 2),
);

// Reserve the longest hint so moving the selection doesn't shift the panel.
export function longest_settings_hint(settings: Settings) {
	const rows = [
		...fields,
		sandbox_row,
		mcp_row,
		...settings_sections,
		extensions_section,
	];

	return Math.max(
		...rows.map((f) => row_hint(f, settings.database).length),
	);
}

// Leave four cells for the row markers and eight for the value.
export const settings_label_width = (room: number) =>
	Math.min(widest_label + 2, Math.max(1, room - 12));

// A row asked for by key shows even when its section was folded.
export function initial_section(
	settings: Settings,
	initial?: Field['key'],
) {
	const key =
		initial === 'ask_user'
			? settings.extensions.ask_user_key
			: initial;

	const opened = section_of(key);

	if (opened) settings.folds.set(opened.id, false);

	const sandbox =
		sandbox_fields.some((f) => f.key === key) &&
		settings.extensions.active('sandbox');

	return { key, section: sandbox ? ('sandbox' as const) : undefined };
}

// The sandbox fields and the MCP servers sit behind one row each, in a
// panel of their own.
const general: readonly SettingsRow[] = [
	...fields.filter((f) => !sandbox_fields.includes(f)),
	default_row,
	role_row,
	mcp_row,
	sandbox_row,
];

// The rows of a panel that match `search` (lowercase; empty for all). A
// search in the general panel also finds the sandbox fields.
// Model fields need the catalogue; thinking only shows for models that reason.
export function settings_rows(
	settings: Settings,
	section: SettingsSection,
	search: string,
): SettingsRow[] {
	const { extensions } = settings;

	const matching = (() => {
		if (section === 'mcp')
			return (settings.mcp?.list ?? []).map(server_row);

		if (section) return sandbox_fields;

		return [
			...general,
			...extensions.rows,
			...(search ? sandbox_fields : []),
		];
	})();

	const rows = matching.filter((f) => {
		if (f.kind === 'extension')
			return (
				search === extensions_section.title.toLowerCase() ||
				f.id.toLowerCase().includes(search) ||
				f.label.toLowerCase().includes(search)
			);

		if (search && !f.label.toLowerCase().includes(search))
			return false;

		if (f.kind === 'group') return extensions.active(f.key);

		if (
			f.kind === 'heading' ||
			f.kind === 'server' ||
			f.kind === 'file'
		)
			return true;

		if (f.key === 'ask_user')
			return f.key === extensions.ask_user_key;

		if (f.key.startsWith('sandbox_'))
			return extensions.active('sandbox');

		if (f.key === 'agent_limit' || f.key === 'branch_prompt')
			return extensions.active('agents');

		return f.kind === 'pick' || f.kind === 'action'
			? !!settings.catalog
			: f.key !== 'thinking' || settings.choices(f).length > 0;
	});

	return section || search ? rows : with_headings(rows, settings);
}

// The rows of the first screen under a heading per section, less the
// rows of a folded one.
function with_headings(
	rows: SettingsRow[],
	settings: Settings,
): SettingsRow[] {
	const sections = [...settings_sections, extensions_section];

	return sections.flatMap<SettingsRow>((s) => {
		const own =
			s.id === 'extensions'
				? rows.filter((r) => r.kind === 'extension')
				: s.keys.flatMap((key) => rows.filter((r) => r.key === key));

		if (!own.length) return [];
		const folded = settings.folds.has(s.id);

		return [
			{
				kind: 'heading',
				key: `section:${s.id}`,
				label: (folded ? '▸ ' : '▾ ') + s.title,
				hint: s.hint,
				id: s.id,
				count: own.length,
			},
			...own.slice(0, settings.folds.shown(s.id, own.length)),
		];
	});
}

// Start a section change and tell the panel whether to schedule steps.
export function turn_section(
	settings: Settings,
	shown: readonly SettingsRow[],
	id: string,
	folded: boolean,
) {
	if (settings.reduce_motion === 'on') {
		settings.folds.set(id, folded);

		return false;
	}

	const sizes = new Map(
		shown.flatMap((r) =>
			r.kind === 'heading' ? [[r.id, r.count] as const] : [],
		),
	);

	settings.folds.turn(id, folded, (key) => sizes.get(key) ?? 0);

	return true;
}

// The keys line under the panel for the selected row.
export function settings_key_hint(
	row: SettingsRow | undefined,
	state: {
		editing: boolean;
		filter: string;
		section: SettingsSection;
	},
) {
	if (state.editing) return 'Enter save · Esc cancel';

	if (state.filter)
		return '↑↓ move · Enter choose · Esc clear filter';

	if (row?.kind === 'heading')
		return '↑↓ move · Enter or ←→ fold · PgUp/PgDn section · Esc close';

	if (row?.kind === 'action')
		return '↑↓ move · Enter save · Esc close';

	if (row?.kind === 'group' || row?.kind === 'file')
		return '↑↓ move · Enter open · PgUp/PgDn section · Esc close';
	const leave = state.section ? 'Esc back to settings' : 'Esc close';

	if (!row) return leave;

	if (row.kind === 'server')
		return `↑↓ move · Enter or ←→ on/off · ${leave}`;

	const jump = state.section ? '' : ' · PgUp/PgDn section';

	return row.kind === 'text'
		? `↑↓ move · Enter edit${jump} · ${leave}`
		: `↑↓ move · ←→ change${jump} · ${leave}`;
}
