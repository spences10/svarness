import { createModels, hasApi } from '@earendil-works/pi-ai';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import type { ChatModel, Model, WorkspaceTools } from '@sth/core';
import {
	bind_model,
	ConfigurationError,
	consume_stream,
} from './protocol';

export { read_proposal } from './protocol';

function create_live_model(
	tools?: WorkspaceTools,
): Model & ChatModel {
	const models = createModels();
	models.setProvider(openaiProvider());
	return bind_model(async (context, choice, signal, on_text) => {
		const api_key = process.env.OPENAI_API_KEY;
		if (!api_key) {
			const { request_with_pi } = await import('./pi-login');
			signal.throwIfAborted();
			return request_with_pi(context, choice, signal, on_text);
		}
		const id = process.env.OPENAI_MODEL ?? 'gpt-4.1-mini';
		const model = models.getModel('openai', id);
		if (!model || !hasApi(model, 'openai-responses')) {
			throw new ConfigurationError(
				'Choose a supported OpenAI chat model for OPENAI_MODEL.',
			);
		}
		const events = models.stream(model, context(model), {
			apiKey: api_key,
			signal,
			toolChoice:
				choice === 'auto'
					? 'auto'
					: { type: 'function', name: choice },
		});
		return consume_stream(events, signal, on_text);
	}, tools);
}

export { create_live_model as createLiveModel };
