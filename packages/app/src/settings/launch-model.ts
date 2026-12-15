import { thinking_values } from '@svarness/domain';
import { env_selection, type ModelAccess } from '@svarness/model';
import type { LiveLaunch } from '../args.ts';
import type { Settings } from './settings.svelte.ts';

// Catalogue IDs, including providers the user has not signed in to yet.
export function list_models(access: ModelAccess): string[] {
	return access
		.providers()
		.flatMap(({ id }) =>
			access.models(id).map((model) => `${id}/${model.id}`),
		)
		.sort();
}

// Apply once after opening the session, like /model, never /model default.
export function apply_launch_model(
	settings: Settings,
	access: ModelAccess,
	{ model, thinking }: Pick<LiveLaunch, 'model' | 'thinking'>,
): void {
	if (model === undefined && thinking === undefined) return;

	const chosen =
		model === undefined ? undefined : env_selection(model);

	if (model !== undefined && !chosen)
		throw new Error('--model expects provider/model.');

	const active =
		chosen ?? settings.model_override ?? settings.session_model.value;

	const info = access.model(active.provider, active.model);

	if (
		chosen &&
		(!info ||
			!access.providers().some((p) => p.id === chosen.provider))
	)
		throw new Error(
			`Unknown --model ${model}. Use --list-models to see available IDs.`,
		);

	if (thinking !== undefined) {
		// Until a model is chosen, any requested level is valid.
		const levels: readonly string[] =
			info?.thinking ?? thinking_values;

		const supported = levels.length ? levels : ['off'];

		if (!supported.includes(thinking))
			throw new Error(
				`Unsupported --thinking ${thinking} for ${active.provider}/${active.model}. Choose ${supported.join(', ')}.`,
			);
	}

	settings.session_model.select({
		...chosen,
		thinking: thinking ?? settings.thinking,
	});
}
