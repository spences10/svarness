import { hasApi } from '@earendil-works/pi-ai';
import {
	ModelRuntime,
	SettingsManager,
} from '@earendil-works/pi-coding-agent';
import {
	ConfigurationError,
	consume_stream,
	type Request,
} from './protocol';

// Use Pi's model transport and refresh logic, not its agent loop or tools.
export const request_with_pi: Request = async (
	context,
	choice,
	signal,
	on_text,
) => {
	const runtime = await ModelRuntime.create({
		modelsPath: null,
		refreshOnCreate: false,
		signal,
	});
	try {
		const provider = 'openai-codex';
		const credentials = await runtime.listCredentials({ signal });
		if (
			!credentials.some(
				(c) => c.providerId === provider && c.type === 'oauth',
			)
		) {
			throw new ConfigurationError(
				'No OpenAI Codex login found in Pi. Use /login in Pi or set OPENAI_API_KEY for direct API access.',
			);
		}
		const settings = SettingsManager.create(process.cwd());
		const id =
			process.env.OPENAI_MODEL ??
			(settings.getDefaultProvider() === provider
				? settings.getDefaultModel()
				: undefined) ??
			'gpt-6.2-sol';
		const model = runtime.getModel(provider, id);
		if (!model || !hasApi(model, 'openai-codex-responses')) {
			throw new ConfigurationError(
				'Choose a supported OpenAI Codex model.',
			);
		}
		signal.throwIfAborted();
		const events = runtime.stream(model, context(model), {
			signal,
			toolChoice: choice === 'auto' ? 'auto' : 'required',
		});
		return await consume_stream(events, signal, on_text);
	} finally {
		await runtime.settleCredentialWrites();
	}
};
