import type { ExtensionToggle } from '@svarness/domain/extension-api';
import type { ExtensionRow } from './extension-choices.svelte.ts';
import type { SettingsGroup } from './extension-settings.svelte.ts';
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
	| ExtensionRow
	| typeof role_row
	| typeof default_row
	| Field
	| typeof sandbox_row
	| SettingsGroup
	| (ExtensionToggle & { kind: 'toggle' });

export type TextRow = Extract<SettingsRow, { kind: 'text' }>;

function is_extension(row: SettingsRow) {
	return row.kind === 'extension' || 'save' in row;
}

export type SettingsSection = string | undefined;

const widest_label = Math.max(
	...fields.map((f) => f.label.length),
	...settings_sections.map((s) => s.title.length + 2),
);

export function longest_settings_hint(settings: Settings) {
	const rows = [
		...fields,
		sandbox_row,
		...settings.extensions.groups.values(),
		...settings_sections,
		extensions_section,
	];

	return Math.max(
		...rows.map((f) => row_hint(f, settings.database).length),
	);
}

export const settings_label_width = (room: number) =>
	Math.min(widest_label + 2, Math.max(1, room - 12));

const sandbox_active = (settings: Settings) =>
	!settings.sandbox || !!settings.sandbox();

export function initial_section(
	settings: Settings,
	key?: Field['key'],
) {
	const opened = section_of(key);

	if (opened) settings.folds.set(opened.id, false);

	const sandbox =
		sandbox_fields.some((f) => f.key === key) &&
		sandbox_active(settings);

	return { key, section: sandbox ? ('sandbox' as const) : undefined };
}

const general: readonly SettingsRow[] = [
	...fields.filter((f) => !sandbox_fields.includes(f)),
	default_row,
	role_row,
	sandbox_row,
];

export function settings_rows(
	settings: Settings,
	section: SettingsSection,
	search: string,
): SettingsRow[] {
	const { extensions } = settings;

	const matching = (() => {
		if (section === 'sandbox') return sandbox_fields;

		if (section) {
			const group = extensions.groups.get(section);

			if (!group) return [];

			return [
				...group.fields,
				...group.rows.map((row) => ({
					...row,
					kind: 'toggle' as const,
					key: `toggle:${row.key}`,
				})),
			];
		}

		const groups = Array.from(extensions.groups.values());

		return [
			...general,
			...groups,
			...extensions.rows,
			...(search ? sandbox_fields : []),
			...(search ? groups.flatMap((group) => group.fields) : []),
		];
	})();

	const rows = matching.filter((f) => {
		if (is_extension(f))
			return (
				search === extensions_section.title.toLowerCase() ||
				f.id.toLowerCase().includes(search) ||
				f.label.toLowerCase().includes(search)
			);

		if (search && !f.label.toLowerCase().includes(search))
			return false;

		if (f.kind === 'group')
			return 'rows' in f || sandbox_active(settings);

		if (
			f.kind === 'heading' ||
			f.kind === 'toggle' ||
			f.kind === 'file'
		)
			return true;

		if (f.key.startsWith('sandbox_')) return sandbox_active(settings);

		if (f.key === 'agent_limit' || f.key === 'branch_prompt')
			return settings.agents?.() ?? true;

		return f.kind === 'pick' || f.kind === 'action'
			? !!settings.catalog
			: f.key !== 'thinking' || settings.choices(f).length > 0;
	});

	return section || search ? rows : with_headings(rows, settings);
}

function with_headings(
	rows: SettingsRow[],
	settings: Settings,
): SettingsRow[] {
	const sections = [...settings_sections, extensions_section];

	return sections.flatMap<SettingsRow>((s) => {
		const own =
			s.id === 'extensions'
				? rows.filter(is_extension)
				: s.keys.flatMap((key) => rows.filter((r) => r.key === key));

		if (s.id === 'sandboxes')
			own.push(
				...rows.filter((r) => r.kind === 'group' && 'rows' in r),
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
			...own.slice(0, settings.folds.shown(s.id, own.length)),
		];
	});
}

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
		return row?.kind === 'text'
			? '↑↓ move · Enter edit · Esc clear filter'
			: '↑↓ move · Enter choose · Esc clear filter';

	if (row?.kind === 'heading')
		return '↑↓ move · Enter or ←→ fold · PgUp/PgDn section · Esc close';

	if (row?.kind === 'action')
		return '↑↓ move · Enter save · Esc close';

	if (row?.kind === 'group' || row?.kind === 'file')
		return '↑↓ move · Enter open · PgUp/PgDn section · Esc close';
	const leave = state.section ? 'Esc back to settings' : 'Esc close';

	if (!row) return leave;

	if (row.kind === 'toggle')
		return `↑↓ move · Enter or ←→ on/off · ${leave}`;

	const jump = state.section ? '' : ' · PgUp/PgDn section';

	return row.kind === 'text'
		? `↑↓ move · Enter edit${jump} · ${leave}`
		: `↑↓ move · ←→ change${jump} · ${leave}`;
}
