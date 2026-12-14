import {
	create_live_model,
	env_selection,
	open_model_access,
	type ModelAccess,
} from '@svarness/model';
import type { ModelSource } from './run.ts';

/**
 * Real models from `provider/model` strings (the form SVARNESS_MODEL
 * takes), signed in the way svarness is: its stored login or the
 * provider's API key variable. Fails before any run when a model has no
 * credentials. Secrets are never read here, only passed through.
 */
export async function live_sources(
	specs: readonly string[],
	thinking?: string,
	access?: ModelAccess,
): Promise<ModelSource[]> {
	const models = access ?? (await open_model_access());

	const sources: ModelSource[] = [];

	for (const spec of specs) {
		const chosen = env_selection(spec);

		if (!chosen)
			throw new Error(`Expected provider/model, got "${spec}".`);
		const selection = { ...chosen, thinking };

		await models.resolve(selection);

		sources.push({
			name: spec,
			create: (tools) =>
				create_live_model(
					tools,
					() => selection,
					Promise.resolve(models),
					undefined,
					undefined,
					{ env_override: false, suggesting: () => false },
				),
		});
	}

	return sources;
}
