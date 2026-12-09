// The rows of the settings panel (settings-panel.svelte): which show in
// each of its panels and under a filter, and the key hint for one.
import {
	approval_field,
	approval_fields,
	approvals_group,
} from '@svarness/view';
import { mcp_row, server_row, type McpServerRow } from './mcp-fields';
import { sandbox_fields, sandbox_row } from './sandbox-fields';
import { fields, type Field, type Settings } from './settings.svelte';

const role_row = {
	kind: 'file',
	key: 'role',
	label: 'Personal role',
	hint: 'Open your role.md. You can also ask the agent to change your role.',
} as const;

export type SettingsRow =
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
// search in the general panel also finds the sandbox fields, so they can
// be changed without opening Sandbox. Model fields need the catalogue;
// thinking only shows for models that reason.
export function settings_rows(
	settings: Settings,
	section: SettingsSection,
	search: string,
): SettingsRow[] {
	const rows = (() => {
		if (section === 'mcp')
			return (settings.mcp?.list ?? []).map(server_row);

		if (section === 'approvals') return approval_fields;

		if (section) return sandbox_fields;

		return search ? [...general, ...sandbox_fields] : general;
	})();

	return rows.filter((f) => {
		if (search && !f.label.toLowerCase().includes(search))
			return false;

		if (
			f.kind === 'group' ||
			f.kind === 'server' ||
			f.kind === 'file'
		)
			return true;

		return f.kind === 'pick'
			? !!settings.catalog
			: f.key !== 'thinking' || settings.choices(f).length > 0;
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

	if (row?.kind === 'group' || row?.kind === 'file')
		return '↑↓ move · Enter open · Esc close';
	const leave = state.section ? 'Esc back to settings' : 'Esc close';

	if (!row) return leave;

	if (row.kind === 'server')
		return `↑↓ move · Enter or ←→ on/off · ${leave}`;

	return row.kind === 'text'
		? `↑↓ move · Enter edit · ${leave}`
		: `↑↓ move · ←→ change · ${leave}`;
}
