import type {
	ExtensionSettingsGroup,
	ExtensionToggle,
} from '@svarness/domain/extension-api';
import type { SettingsStore } from '@svarness/settings';
import { SvelteMap } from 'svelte/reactivity';
import {
	approval_preferences,
	type ApprovalKey,
} from './approval-fields.ts';
import {
	extension_choices,
	type ExtensionChoiceRow,
} from './extension-choices.svelte.ts';
import type { Settings } from './settings.svelte.ts';

type ExtensionSwitch = {
	id: string;
	label: string;
	hint: string;
	active: boolean;
	enabled: boolean;
	live_tools: boolean;
};

const switch_key = (id: string) => `extension:${id}`;

const legacy_switches = new Map<string, ApprovalKey>(
	approval_preferences.flatMap((field) =>
		'extension' in field
			? [[field.extension, field.key] as const]
			: [],
	),
);

export type ToggleGroup = Pick<
	ExtensionSettingsGroup,
	'key' | 'label' | 'hint' | 'empty'
> & {
	kind: 'group';
	readonly rows: readonly ExtensionToggle[];
};

export class ExtensionSettings {
	readonly groups = new SvelteMap<string, ToggleGroup>();
	readonly #store?: SettingsStore;
	readonly #settings?: Pick<Settings, 'get' | 'set'>;
	readonly #switches = new SvelteMap<string, ExtensionSwitch>();
	readonly #choices = new SvelteMap<
		string,
		readonly ExtensionChoiceRow[]
	>();

	constructor(store?: SettingsStore, settings?: Settings) {
		this.#store = store;
		this.#settings = settings;
	}

	active(id: string): boolean {
		const key = legacy_switches.get(id);

		if (key && this.#settings)
			return this.#settings.get(key) === 'on';

		return (
			this.#switches.get(id)?.active ??
			this.#store?.getSetting(key ?? switch_key(id)) !== 'off'
		);
	}

	tools_active(id: string) {
		return !this.#switches.get(id)?.live_tools || this.active(id);
	}

	add(
		id: string,
		label: string,
		hint: string,
		live_tools = false,
	): boolean {
		const active = this.active(id);

		if (!this.#switches.has(id))
			this.#switches.set(id, {
				id,
				label,
				hint,
				active,
				enabled: active,
				live_tools,
			});

		return active;
	}

	get list(): readonly ExtensionSwitch[] {
		return Array.from(this.#switches.values(), (row) => {
			if (!legacy_switches.has(row.id) || !this.#settings) return row;
			const active = this.active(row.id);

			return { ...row, active, enabled: active };
		});
	}

	toggle(id: string) {
		const row = this.#switches.get(id);

		if (!row) return;

		const key = legacy_switches.get(id);

		if (key && this.#settings)
			return this.#settings.set(key, this.active(id) ? 'off' : 'on');

		const enabled = !row.enabled;
		const active = row.live_tools ? enabled : row.active;
		this.#store?.setSetting(
			key ?? switch_key(id),
			enabled ? undefined : 'off',
		);
		this.#switches.set(id, { ...row, active, enabled });
	}

	add_group(id: string, group: ExtensionSettingsGroup) {
		const key = `extension-group:${JSON.stringify([id, group.key])}`;
		let rows = $state.raw<readonly ExtensionToggle[]>([]);

		const stop = group.subscribe((next) => {
			rows = [...next];
		});

		const { label, hint, empty } = group;

		this.groups.set(key, {
			kind: 'group',
			key,
			label,
			hint,
			empty,
			get rows() {
				return rows;
			},
		});

		return () => {
			this.groups.delete(key);
			stop();
		};
	}

	choices(id: string) {
		return extension_choices(id, this.#store, (rows) =>
			this.#choices.set(id, rows),
		);
	}

	get rows(): ExtensionChoiceRow[] {
		return this.list.flatMap(
			({ id, label, hint, active, enabled }) => {
				const pending = active !== enabled;
				const value = enabled ? 'On' : 'Off';

				return [
					{
						kind: 'extension' as const,
						id,
						key: switch_key(id),
						label,
						hint: pending
							? `Pending: ${value} after /reload. ${hint}`
							: hint,
						value: pending ? `${value}*` : value,
						cycle: () => this.toggle(id),
					},
					...(this.#choices.get(id) ?? []),
				];
			},
		);
	}
}
