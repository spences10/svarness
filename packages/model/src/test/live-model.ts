import {
	fauxProvider,
	type FauxResponseStep,
} from '@earendil-works/pi-ai';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished, vi } from 'vite-plus/test';
import { open_model_access } from '../access.ts';
import { create_live_model } from '../index.ts';

export async function faux_model(
	responses: FauxResponseStep[],
	read?: Parameters<typeof create_live_model>[5],
) {
	// A developer's model override must not send test requests to a real provider.
	vi.stubEnv('SVARNESS_MODEL', undefined);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});

	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-model-'),
	);

	onTestFinished(() => dir.remove());

	const access = await open_model_access({
		auth_path: join(dir.path, 'svarness', 'auth.json'),
	});

	onTestFinished(() => access.close());

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'plain', reasoning: false }],
	});

	faux.setResponses(responses);
	access.register(faux.provider);

	const { provider, id } = faux.getModel();

	return create_live_model(
		undefined,
		() => ({ provider, model: id }),
		Promise.resolve(access),
		undefined,
		undefined,
		read,
	);
}
