import { choose_model, model_options } from '../models/choices.ts';
import { pick_titles } from '../pick-panel/titles.ts';
import type { ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { message } from './commands.ts';

const no_provider =
	'No provider is set up. /login adds an API key or sign-in, or set the provider’s API key environment variable, e.g. OPENAI_API_KEY.';

function need(models?: ModelServices) {
	if (!models)
		throw new Error('Model providers are unavailable in this mode.');

	return models;
}

export async function model_command(
	args: string,
	settings: Settings,
	models?: ModelServices,
) {
	const access = need(models);

	if (args === 'default')
		return message(settings.session_model.save_default());

	const options = await model_options(access);

	if (args) {
		const choice = options.find((option) => option.id === args);

		if (!choice)
			throw new Error('Use /model to choose an available model.');

		return message(choose_model(settings, choice.id));
	}

	return options.length
		? {
				kind: 'pick' as const,
				pick: 'model' as const,
				title: pick_titles.model,
				options,
			}
		: message(no_provider);
}

export function login_command(models?: ModelServices) {
	const m = need(models);

	if (m.auth_error) throw new Error(m.auth_error);

	return { kind: 'login' as const };
}

export async function setup_command(
	settings: Settings,
	models: ModelServices,
	signed_in: boolean,
) {
	const checked = await models.check_selection(
		settings.session_model.effective(),
	);

	if (!checked.missing) return;

	if (checked.missing === 'credentials' && !signed_in)
		return login_command(models);

	if (settings.session_model.override)
		throw new Error(`Check SVARNESS_MODEL. ${checked.message}`);

	return model_command('', settings, models);
}

export async function logout_command(
	args: string,
	models?: ModelServices,
) {
	const m = need(models);
	const stored = await m.stored();
	const id = args.trim();

	if (!id) {
		const options = stored.map((p) => ({
			id: p,
			label: m.provider_name(p),
			description: p,
		}));

		return options.length
			? {
					kind: 'pick' as const,
					pick: 'logout' as const,
					title: pick_titles.logout,
					options,
				}
			: message(
					'No stored credentials. Environment keys are not stored here; unset them in your shell.',
				);
	}

	if (!stored.includes(id))
		throw new Error(`No stored credentials for ${id}.`);
	await m.logout(id);

	return message(
		`Removed the stored ${m.provider_name(id)} credentials from ${m.auth_path}.`,
	);
}
