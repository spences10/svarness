import { model_options } from '../model-choices.ts';
import { pick_titles } from '../pick-panel/pick-titles.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import type { ModelServices } from '../services.ts';

const no_provider =
	'No provider is set up. /login adds an API key or sign-in, or set the provider’s API key environment variable, e.g. OPENAI_API_KEY.';

function need(models?: ModelServices) {
	if (!models)
		throw new Error('Model providers are unavailable in this mode.');

	return models;
}

// /model: the providers that are ready, then the rest.
export async function model_command(
	args: string,
	settings: Settings,
	models?: ModelServices,
) {
	const access = need(models);

	if (args === 'default')
		return {
			kind: 'message' as const,
			text: settings.session_model.save_default(),
		};

	if (args)
		throw new Error(
			'Use /model to choose, or /model default to save the current selection.',
		);
	const options = await model_options(access);

	return options.length
		? {
				kind: 'pick' as const,
				pick: 'model' as const,
				title: pick_titles.model,
				options,
			}
		: { kind: 'message' as const, text: no_provider };
}

// /login: the panel that adds a key or signs in.
export function login_command(models?: ModelServices) {
	const m = need(models);

	if (m.auth_error) throw new Error(m.auth_error);

	return { kind: 'login' as const };
}

// /logout: the stored credentials to remove, then removing one.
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
			: {
					kind: 'message' as const,
					text: 'No stored credentials. Environment keys are not stored here; unset them in your shell.',
				};
	}

	if (!stored.includes(id))
		throw new Error(`No stored credentials for ${id}.`);
	await m.logout(id);

	return {
		kind: 'message' as const,
		text: `Removed the stored ${m.provider_name(id)} credentials from ${m.auth_path}.`,
	};
}
