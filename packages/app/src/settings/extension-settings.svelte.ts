import type {
	ExtensionSettingsGroup,
	ExtensionToggle,
} from '@svarness/domain/extension-api';
import type { SettingsStore } from '@svarness/settings';
import { SvelteMap } from 'svelte/reactivity';
import { extension_storage } from '../extensions/storage.ts';
import {
	extension_choices,
	type ExtensionRow,
} from './extension-choices.svelte.ts';

type ExtensionSwitch = {
	id: string;
	label: string;
	hint: string;
	active: boolean;
	enabled: boolean;
};

const switch_key = (id: string) => `extension:${id}`;

export type ToggleGroup = Pick<
	ExtensionSettingsGroup,
	'key' | 'label' | 'hint' | 'empty'
> & {
	kind: 'group';
	readonly rows: readonly ExtensionToggle[];
};

export class ExtensionSettings {
	readonly groups = new SvelteMap<string, ToggleGroup>();
	readonly storage: ReturnType<typeof extension_storage>;
	readonly #store?: SettingsStore;
	readonly #switches = new SvelteMap<string, ExtensionSwitch>();
	readonly #choices = new SvelteMap<
		string,
		readonly ExtensionRow[]
	>();

	constructor(store?: SettingsStore) {
		this.#store = store;
		this.storage = extension_storage(store);
	}

	active(id: string): boolean {
		return (
			this.#switches.get(id)?.active ??
			this.#store?.getSetting(switch_key(id)) !== 'off'
		);
	}

	add(id: string, label: string, hint: string): boolean {
		const active = this.active(id);

		if (!this.#switches.has(id))
			this.#switches.set(id, {
				id,
				label,
				hint,
				active,
				enabled: active,
			});

		return active;
	}

	get list(): readonly ExtensionSwitch[] {
		return Array.from(this.#switches.values());
	}

	toggle(id: string) {
		const row = this.#switches.get(id);

		if (!row) return;

		const enabled = !row.enabled;
		this.#store?.setSetting(
			switch_key(id),
			enabled ? undefined : 'off',
		);
		this.#switches.set(id, { ...row, enabled });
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

	get rows(): ExtensionRow[] {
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
