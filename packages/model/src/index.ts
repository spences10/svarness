import type { ChatModel, WorkspaceTools } from '@svarness/core';
import {
	open_model_access,
	type ModelAccess,
	type Selection,
} from './access';
import type { AgentContext } from './agent-context';
import { bind_model, consume_stream } from './protocol';
import { request_reasoning_summary } from './reasoning-summary';
import {
	clean_suggestion,
	max_suggestion_tokens,
	suggestion_context,
	suggestion_prompt,
	suggestion_request,
} from './suggest';

// SVARNESS_MODEL=provider/model overrides the saved choice, for scripts and CI.
export function env_selection(
	value = process.env.SVARNESS_MODEL,
): Selection | undefined {
	const match = value && /^([^/\s]+)\/(\S+)$/.exec(value.trim());

	return match ? { provider: match[1], model: match[2] } : undefined;
}

// selection: the saved provider, model and thinking level.
function create_live_model(
	tools?: WorkspaceTools,
	selection?: () => Selection,
	access?: Promise<ModelAccess>,
	capabilities?: string,
	agent?: () => AgentContext,
	// Read at each ask: false offers no suggestion, so no request is made.
	suggesting?: () => boolean,
): ChatModel {
	let opened = access;

	// Opened on first use, then reused by replies and suggestions alike.
	const models_now = async () => {
		opened ??= open_model_access();

		return opened;
	};

	// The opened access and the chosen model, for a reply or a suggestion.
	const resolve = async () => {
		const models = await models_now();

		const { model, reasoning } = await models.resolve({
			...selection?.(),
			...env_selection(),
		});

		return { models, chosen: model, reasoning };
	};

	const model = bind_model(
		async (context, signal, on_text, on_thinking) => {
			const { models, chosen, reasoning } = await resolve();

			signal.throwIfAborted();

			const events = models.stream(chosen, context(chosen), {
				signal,
				toolChoice: 'auto',
				reasoning,
				onPayload: (payload) => request_reasoning_summary(payload),
			});

			const message = await consume_stream(
				events,
				signal,
				on_text,
				on_thinking,
			);

			return { ...message, context_window: chosen.contextWindow };
		},
		tools,
		capabilities,
		undefined,
		agent,
	);

	return {
		reply: (input) => model.reply(input),
		breakdown: (messages) => model.breakdown?.(messages),
		// One short prompt the user is likely to send next. A suggestion is
		// a nicety, so any failure leaves the composer exactly as it was.
		async suggest({ messages, signal }) {
			if (suggesting && !suggesting()) return undefined;
			const context = suggestion_context(messages);

			if (!context) return undefined;
			const { models, chosen } = await resolve();

			signal.throwIfAborted();
			let text = '';

			const events = models.stream(
				chosen,
				{
					systemPrompt: suggestion_prompt,
					messages: [
						{
							role: 'user',
							content: suggestion_request(context),
							timestamp: Date.now(),
						},
					],
				},
				{ signal, maxTokens: max_suggestion_tokens },
			);

			await consume_stream(events, signal, (delta) => {
				text += delta;
			});

			return clean_suggestion(text);
		},
	};
}

export { create_live_model };

export {
	allowed_subscription_sign_ins,
	login_methods,
	open_model_access,
	type CredentialSource,
	type LoginMethod,
	type ModelAccess,
	type ModelInfo,
	type ProviderInfo,
	type Selection,
} from './access';

export {
	AuthFileError,
	default_auth_path,
	stored_secrets,
} from './auth-file';

export {
	agent_info,
	create_agent_source,
	load_agent_context,
	type AgentContext,
} from './agent-context';

export { ConfigurationError } from './protocol';

export { mask, redact } from './secrets';

export type {
	AuthEvent,
	AuthInteraction,
	AuthPrompt,
	AuthType,
} from '@earendil-works/pi-ai';
