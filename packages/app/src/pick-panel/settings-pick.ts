import { type Choice } from '../commands/commands.ts';
import { model_options, provider_options } from '../model-choices.ts';
import type { ModelServices } from '../services.ts';
import { pick_titles } from './pick-titles.ts';

// A list to pick from for a row of the settings panel.
export type SettingsPick = {
	kind: 'model' | 'provider';
	title: string;
	options: Choice[];
	// Back returns to the settings panel.
	back: true;
};

// The providers, or the chosen provider's models. Throws when there are no
// models to list because no provider is set up.
export async function settings_pick(
	models: ModelServices,
	provider: string | undefined,
	key: 'provider' | 'model',
): Promise<SettingsPick> {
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
