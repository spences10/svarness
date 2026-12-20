import { type Choice } from '../commands/commands.ts';
import {
	classifier_options,
	model_options,
	provider_options,
} from '../models/choices.ts';
import type { ModelServices } from '../services.ts';
import type { PickKey } from '../settings/settings.svelte.ts';
import { pick_titles } from './titles.ts';

export type SettingsPick = {
	kind: PickKey;
	title: string;
	options: Choice[];
	back: true;
};

export async function settings_pick(
	models: ModelServices,
	provider: string | undefined,
	key: PickKey,
): Promise<SettingsPick> {
	if (key === 'classifier')
		return {
			kind: key,
			title: 'Classifier',
			options: await classifier_options(models),
			back: true,
		};

	if (key === 'provider')
		return {
			kind: 'provider',
			title: 'Provider',
			options: await provider_options(models),
			back: true,
		};

	const options = await model_options(models, provider);

	if (!options.length)
		throw new Error(
			'No provider is set up. Choose a provider first, or /login.',
		);

	return {
		kind: 'model',
		title: pick_titles.model,
		options,
		back: true,
	};
}
