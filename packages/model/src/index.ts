import type { ChatModel, WorkspaceTools } from '@svarness/core';
import {
	open_model_access,
	type ModelAccess,
	type Selection,
} from './access';
import type { AgentContext } from './agent-context';
import { compaction_plan } from './compaction';
import { bind_model, consume_stream } from './protocol';
import { request_reasoning_summary } from './reasoning-summary';
import { side_methods } from './side-request';

// SVARNESS_MODEL=provider/model overrides the saved choice, for scripts and CI.
export function env_selection(
	value = process.env.SVARNESS_MODEL,
): Selection | undefined {
	const match = value && /^([^/\s]+)\/(\S+)$/.exec(value.trim());

	return match ? { provider: match[1], model: match[2] } : undefined;
}

// How a request is cached by the provider: `session` is the id of the
// conversation it belongs to (Pi sends it as the cache key), `retention`
// how long the provider keeps the prompt. Off drops the id too.
export type Caching = {
	session?: string;
	retention: 'none' | 'short' | 'long';
};

// selection: the saved provider, model and thinking level.
function create_live_model(
	tools?: WorkspaceTools,
	selection?: () => Selection,
	access?: Promise<ModelAccess>,
	capabilities?: string,
	agent?: () => AgentContext,
	requests?: {
		// Read at each ask: false offers no suggestion, so no request is made.
		suggesting?: () => boolean;
		// Read at each request, so a changed setting or a new session applies.
		caching?: () => Caching;
	},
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

		// Every request of the session carries the same cache options.
		const cached: Pick<ModelAccess, 'stream'> = {
			stream: (target, context, options) => {
				const { session, retention } = requests?.caching?.() ?? {};

				return models.stream(target, context, {
					...options,
					...(session &&
						retention !== 'none' && { sessionId: session }),
					...(retention && { cacheRetention: retention }),
				});
			},
		};

		return { models: cached, chosen: model, reasoning };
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
		plan_compaction: compaction_plan,
		...side_methods(resolve, requests?.suggesting),
	};
}

export { create_live_model };

export {
	default_role,
	read_role,
	role_path,
	save_role,
} from './role-file';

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

export {
	bind_model,
	ConfigurationError,
	type ModelReply,
	type Request,
} from './protocol';

export { built_in_tool_names } from './tool-dispatch';

export { mask, redact } from './secrets';

export type {
	AuthEvent,
	AuthInteraction,
	AuthPrompt,
	AuthType,
} from '@earendil-works/pi-ai';

export {
	open_trust_store,
	type SavedTrust,
	type TrustStore,
} from './trust';
