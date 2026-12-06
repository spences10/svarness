import { createModels, hasApi } from '@earendil-works/pi-ai';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import type { ChatModel, WorkspaceTools } from '@svarness/core';
import {
	bind_model,
	ConfigurationError,
	consume_stream,
} from './protocol';

// model: a configured model id; OPENAI_MODEL takes precedence.
function create_live_model(
	tools?: WorkspaceTools,
	model?: () => string | undefined,
): ChatModel {
	const models = createModels();
	models.setProvider(openaiProvider());
	const configured = () =>
		process.env.OPENAI_MODEL || model?.() || undefined;
	return bind_model(async (context, signal, on_text) => {
		const api_key = process.env.OPENAI_API_KEY;
		if (!api_key) {
			const { request_with_pi } = await import('./pi-login');
			signal.throwIfAborted();
			return request_with_pi(context, signal, on_text, configured());
		}
		const id = configured() ?? 'gpt-4.1-mini';
		const model = models.getModel('openai', id);
		if (!model || !hasApi(model, 'openai-responses')) {
			throw new ConfigurationError(
				'Choose a supported OpenAI chat model in /settings or OPENAI_MODEL.',
			);
		}
		const events = models.stream(model, context(model), {
			apiKey: api_key,
			signal,
			toolChoice: 'auto',
		});
		return consume_stream(events, signal, on_text);
	}, tools);
}

export { create_live_model as createLiveModel };
