import type { History, SavedModel } from '@svarness/history';
import type { SettingsStore } from '@svarness/settings';
import { thinking_levels } from '../model-catalog.ts';

export const is_model_field = (
	key: string,
): key is keyof SavedModel =>
	key === 'provider' || key === 'model' || key === 'thinking';

// Only an explicit save changes the defaults. Read them again on /new so
// a default saved by another process is visible without restarting.
export class SessionModel {
	value: SavedModel;
	readonly #store?: SettingsStore;
	#save?: (value: SavedModel) => void;
	#saved = false;

	constructor(store?: SettingsStore) {
		this.#store = store;
		this.value = $state.raw(this.#defaults());
	}

	#defaults(): SavedModel {
		const thinking = this.#store?.getSetting('thinking');

		return {
			provider: this.#store?.getSetting('provider') ?? '',
			model: this.#store?.getSetting('model') ?? '',
			thinking:
				thinking_levels.find((level) => level.value === thinking)
					?.value ?? 'off',
		};
	}

	enter(
		history: History,
		workspace: string,
		id: string,
		resume = false,
	) {
		const stored = resume
			? history.selection.load(workspace, id)
			: undefined;

		this.value = stored ?? this.#defaults();
		this.#save = (value) =>
			history.selection.save(workspace, id, value);
		this.#saved = !!stored;

		if (resume) this.persist();
	}

	// Write the initial choice even if the default never changed. Only
	// acknowledge it once the enclosing transaction has committed.
	write_pending() {
		if (this.#saved || !this.#save) return;
		this.#save(this.value);

		return () => {
			this.#saved = true;
		};
	}

	persist() {
		const mark_saved = this.write_pending();
		mark_saved?.();
	}

	select(change: Partial<SavedModel>) {
		const next = { ...this.value, ...change };

		if (
			change.provider !== undefined &&
			change.provider !== this.value.provider
		)
			next.model = change.model ?? '';
		this.#save?.(next);
		this.value = next;
		this.#saved = !!this.#save;
	}

	save_default() {
		const { provider, model, thinking } = this.value;

		if (!model) throw new Error('Choose a model with /model first.');
		this.#store?.setSetting('provider', provider || undefined);
		this.#store?.setSetting('model', model);
		this.#store?.setSetting('thinking', thinking);

		return `Default for new sessions · ${provider}/${model} · thinking ${thinking}`;
	}
}
