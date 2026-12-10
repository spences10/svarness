import type { Choice } from '../commands/commands.ts';
import { choose_model, model_options } from '../model-choices.ts';
import type { ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { settings_pick } from './settings-pick.ts';

// A list to pick from; back returns to the settings panel.
export type PickList = {
	kind: 'model' | 'provider' | 'logout';
	title: string;
	options: Choice[];
	back: boolean;
};

// What the flow needs from the app.
export type PickHost = {
	settings: () => Settings;
	// Providers and models; absent in the offline demo.
	models: () => ModelServices | undefined;
	// Shows the pick list, the settings panel, or nothing.
	show: (panel: 'pick' | 'settings' | undefined) => void;
	// Shows why a list could not open or a choice failed.
	report: (message: string) => void;
	notice: (text: string) => void;
	logout: (id: string) => void;
};

// The model, provider and log-out lists, opened by a command or from a
// row of the settings panel. Choosing a provider goes on to its models.
export class PickFlow {
	list = $state.raw<PickList>();
	// The settings row to focus when the settings panel shows again.
	settings_focus = $state<'provider' | 'model'>();

	readonly #host: PickHost;

	constructor(host: PickHost) {
		this.#host = host;
	}

	open(next: PickList) {
		this.list = next;
		this.#host.show('pick');
	}

	close() {
		this.#host.show(this.list?.back ? 'settings' : undefined);
		this.list = undefined;
	}

	close_settings() {
		this.#host.show(undefined);
		this.settings_focus = undefined;
	}

	async from_settings(key: 'provider' | 'model') {
		const models = this.#host.models();

		if (!models) return;
		this.settings_focus = key;

		try {
			this.open(
				await settings_pick(
					models,
					this.#host.settings().provider || undefined,
					key,
				),
			);
		} catch (error) {
			this.#host.report(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	async choose(option: Choice) {
		const current = this.list;
		const models = this.#host.models();
		const settings = this.#host.settings();

		if (!current || !models) return;

		try {
			if (current.kind === 'model') {
				const text = choose_model(settings, option.id);
				this.close();

				if (!current.back) this.#host.notice(text);
			} else if (current.kind === 'provider') {
				settings.set('provider', option.id);
				this.settings_focus = 'model';
				this.open({
					kind: 'model',
					title: `Model · ${option.label}`,
					options: await model_options(models, option.id),
					back: true,
				});
			} else {
				this.close();
				this.#host.logout(option.id);
			}
		} catch (error) {
			this.#host.report(
				error instanceof Error ? error.message : String(error),
			);
			this.close();
		}
	}
}
