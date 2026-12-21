import type { History, SavedModel } from '@svarness/history';
import { effective_selection } from '@svarness/model';
import type { SettingsStore } from '@svarness/settings';
import { thinking_values } from '@svarness/domain';

export const is_model_field = (
	key: string,
): key is keyof SavedModel =>
	key === 'provider' || key === 'model' || key === 'thinking';

export class SessionModel {
	value: SavedModel;
	readonly #store?: SettingsStore;
	#save?: (value: SavedModel) => void;
	#saved = false;

	readonly override?: Pick<SavedModel, 'provider' | 'model'>;

	constructor(
		store?: SettingsStore,
		override?: SessionModel['override'],
	) {
		this.#store = store;
		this.override = override;
		this.value = $state.raw(this.#defaults());
	}

	effective(selection = this.value) {
		return effective_selection(selection, this.override);
	}

	#defaults(): SavedModel {
		const thinking = this.#store?.getSetting('thinking');

		return {
			provider: this.#store?.getSetting('provider') ?? '',
			model: this.#store?.getSetting('model') ?? '',
			thinking:
				thinking_values.find((level) => level === thinking) ?? 'off',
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
