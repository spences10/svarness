import { error_text } from '@svarness/core';
import type { Choice } from '../commands/commands.ts';
import { choose_model, model_options } from '../models/choices.ts';
import type { ModelServices } from '../services.ts';
import type {
	PickKey,
	Settings,
} from '../settings/settings.svelte.ts';
import { settings_pick } from './settings-pick.ts';

export type PickList = {
	kind: PickKey | 'logout';
	title: string;
	options: Choice[];
	back: boolean;
	selected?: () => void;
};

export type PickHost = {
	settings: () => Settings;
	models: () => ModelServices | undefined;
	show: (panel: 'pick' | 'settings' | undefined) => void;
	report: (message: string) => void;
	notice: (text: string) => void;
	logout: (id: string) => void;
};

export class PickFlow {
	list = $state.raw<PickList>();
	settings_focus = $state<PickKey>();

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

	async from_settings(key: PickKey) {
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
			this.#host.report(error_text(error));
		}
	}

	async choose(option: Choice) {
		const current = this.list;
		const models = this.#host.models();
		const settings = this.#host.settings();

		if (!current || !models) return;

		try {
			if (current.kind === 'classifier') {
				settings.set('classifier', option.id);
				this.close();
			} else if (current.kind === 'model') {
				const text = choose_model(settings, option.id);
				this.close();

				if (!current.back) this.#host.notice(text);
				current.selected?.();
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
			this.#host.report(error_text(error));
			this.close();
		}
	}
}
