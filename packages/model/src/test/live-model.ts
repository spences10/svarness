import {
	fauxProvider,
	type FauxResponseStep,
} from '@earendil-works/pi-ai';
import { onTestFinished, vi } from 'vite-plus/test';
import { join } from 'node:path';
import { open_model_access } from '../access.ts';
import { create_live_model } from '../index.ts';
import { scratch_dir } from './scratch.ts';

export async function faux_model(
	responses: FauxResponseStep[],
	read?: Parameters<typeof create_live_model>[5],
) {
	// A developer's model override must not send these requests off-machine.
	vi.stubEnv('SVARNESS_MODEL', undefined);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});

	const dir = scratch_dir('svarness-model-');

	const access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});

	onTestFinished(() => access.close());

	const selection = { provider: 'fake', model: 'plain' };

	const faux = fauxProvider({
		provider: selection.provider,
		models: [{ id: selection.model, reasoning: false }],
	});

	faux.setResponses(responses);
	access.register(faux.provider);

	return create_live_model(
		undefined,
		() => selection,
		Promise.resolve(access),
		undefined,
		undefined,
		read,
	);
}
