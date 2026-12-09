// The rows of the settings panel (settings-panel.svelte): which show in
// each of its panels and under a filter, and the key hint for one.
import {
	approval_field,
	approval_fields,
	approvals_group,
} from '@svarness/view';
import { mcp_row, server_row, type McpServerRow } from './mcp-fields';
import { sandbox_fields, sandbox_row } from './sandbox-fields';
import { settings_sections } from './settings-sections';
import { fields, type Field, type Settings } from './settings.svelte';

const role_row = {
	kind: 'file',
	key: 'role',
	label: 'Personal role',
	hint: 'Open your role.md. You can also ask the agent to change your role.',
} as const;

// The heading of a section of the first screen. Enter or Left / Right
// folds it; its rows stay out of the list while it is folded.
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
	| typeof approvals_group
	| typeof role_row
	| Field
	| typeof sandbox_row
	| typeof mcp_row
	| McpServerRow;

export type SettingsSection =
	| 'sandbox'
	| 'mcp'
	| 'approvals'
	| undefined;

export function initial_section(key?: Field['key']): SettingsSection {
	if (approval_field(key)) return 'approvals';

	return sandbox_fields.some((f) => f.key === key)
		? 'sandbox'
		: undefined;
}

// The sandbox fields and the MCP servers sit behind one row each, in a
// panel of their own.
const general: readonly SettingsRow[] = [
	...fields.flatMap<SettingsRow>((f) => {
		if (f.key === approval_fields[0].key) return [approvals_group];

		return sandbox_fields.includes(f) || approval_field(f.key)
			? []
			: [f];
	}),
	role_row,
	mcp_row,
	sandbox_row,
];

// The rows of a panel that match `search` (lowercase; empty for all). A
// search in the general panel also finds the approval and sandbox fields.
// Model fields need the catalogue; thinking only shows for models that reason.
export function settings_rows(
	settings: Settings,
	section: SettingsSection,
	search: string,
): SettingsRow[] {
	const matching = (() => {
		if (section === 'mcp')
			return (settings.mcp?.list ?? []).map(server_row);

		if (section === 'approvals') return approval_fields;

		if (section) return sandbox_fields;

		return search
			? [...general, ...approval_fields, ...sandbox_fields]
			: general;
	})();

	const rows = matching.filter((f) => {
		if (search && !f.label.toLowerCase().includes(search))
			return false;

		if (
			f.kind === 'heading' ||
			f.kind === 'group' ||
			f.kind === 'server' ||
			f.kind === 'file'
		)
			return true;

		return f.kind === 'pick'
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
	return settings_sections.flatMap<SettingsRow>((s) => {
		const own = s.keys.flatMap((key) =>
			rows.filter((r) => r.key === key),
		);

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
			...(folded ? [] : own),
		];
	});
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
