import type { SettingsStore } from '@svarness/settings';
import { SvelteMap } from 'svelte/reactivity';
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
};

const switch_key = (id: string) => `extension:${id}`;

const preference_key = (id: string) =>
	id === 'ask-user' ? 'ask_user' : switch_key(id);

// A switch is registered before the extension starts, even if it is off.
// The saved choice and the running session can differ until /reload.
export class ExtensionSettings {
	readonly #store?: SettingsStore;
	readonly #settings?: Pick<Settings, 'ask_user' | 'set'>;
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
		// The ask_user tool is offered per turn. Its panel also serves the
		// app's own questions and remains mounted when the tool is off.
		if (id === 'ask-user' && this.#settings)
			return this.#settings.ask_user === 'on';

		return (
			this.#switches.get(id)?.active ??
			this.#store?.getSetting(preference_key(id)) !== 'off'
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

	get ask_user_key() {
		return this.#switches.has('ask-user')
			? switch_key('ask-user')
			: 'ask_user';
	}

	get list(): readonly ExtensionSwitch[] {
		return Array.from(this.#switches.values(), (row) => {
			if (row.id !== 'ask-user' || !this.#settings) return row;
			const active = this.active(row.id);

			return { ...row, active, enabled: active };
		});
	}

	toggle(id: string) {
		const row = this.#switches.get(id);

		if (!row) return;

		if (id === 'ask-user' && this.#settings)
			return this.#settings.set(
				'ask_user',
				this.active(id) ? 'off' : 'on',
			);

		const enabled = !row.enabled;
		const active = id === 'ask-user' ? enabled : row.active;
		this.#store?.setSetting(
			preference_key(id),
			enabled ? undefined : 'off',
		);
		this.#switches.set(id, { ...row, active, enabled });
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
