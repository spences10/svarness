import type { ChatModel, WorkspaceTools } from '@svarness/core';
import {
	open_model_access,
	type ModelAccess,
	type Selection,
} from './access';
import type { AgentContext } from './agent-context';
import { request_reasoning_summary } from './reasoning-summary';
import { bind_model, consume_stream } from './protocol';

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
): ChatModel {
	let opened = access;

	return bind_model(
		async (context, signal, on_text, on_thinking) => {
			opened ??= open_model_access();
			const models = await opened;
			signal.throwIfAborted();
			const saved = selection?.() ?? {};

			const { model, reasoning } = await models.resolve({
				...saved,
				...env_selection(),
			});

			signal.throwIfAborted();

			const events = models.stream(model, context(model), {
				signal,
				toolChoice: 'auto',
				reasoning,
				onPayload: (payload) => request_reasoning_summary(payload),
			});

			return consume_stream(events, signal, on_text, on_thinking);
		},
		tools,
		capabilities,
		undefined,
		agent,
	);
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

export { AuthFileError, default_auth_path } from './auth-file';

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
