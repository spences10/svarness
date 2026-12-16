import type { ChatModel, WorkspaceTools } from '@svarness/domain';
import {
	open_model_access,
	type ModelAccess,
	type Selection,
} from './access.ts';
import type { AgentContext } from './agent-context.ts';
import { audio_options, prepare_audio } from './audio.ts';
import { compaction_plan } from './compaction.ts';
import { with_resized_images, type ResizeCache } from './images.ts';
import {
	bind_model,
	consume_stream,
	type ModelCapabilities,
} from './protocol.ts';
import { request_reasoning_summary } from './reasoning-summary.ts';
import {
	with_request_settings,
	type Caching,
	type RequestSettings,
} from './request-options.ts';
import { side_methods } from './side-request.ts';

// SVARNESS_MODEL=provider/model overrides the saved choice, for scripts and CI.
export function env_selection(value = process.env.SVARNESS_MODEL) {
	const match = value && /^([^/\s]+)\/(\S+)$/.exec(value.trim());

	return match ? { provider: match[1], model: match[2] } : undefined;
}

type LiveModelSettings = {
	// Set false for an explicit choice that SVARNESS_MODEL must not replace.
	env_override?: boolean;
	// Read at each ask: false offers no suggestion, so no request is made.
	suggesting?: () => boolean;
	// Read at each request, so a changed setting or a new session applies.
	caching?: () => Caching;
	// Read at each request: timeout, retries, reply length and proxy.
	requests?: () => RequestSettings;
	context_window?: (
		provider: string,
		model: string,
	) => number | undefined;
};

// selection: the saved provider, model and thinking level.
function create_live_model(
	tools?: WorkspaceTools,
	selection?: () => Selection,
	access?: Promise<ModelAccess>,
	capabilities?: ModelCapabilities,
	agent?: () => AgentContext,
	read?: LiveModelSettings,
): ChatModel {
	const { suggesting } = read ?? {};

	let opened = access;

	// Opened on first use, then reused by replies and suggestions alike.
	const models_now = async () => {
		opened ??= open_model_access();

		return opened;
	};

	const active = () => ({
		...selection?.(),
		...(read?.env_override !== false && env_selection()),
	});

	// The opened access and the chosen model, for a reply or a suggestion.
	const resolve = async (audio = false) => {
		const models = with_request_settings(
			await models_now(),
			audio ? { requests: read?.requests } : (read ?? {}),
		);

		const { model, reasoning } = await models.resolve(active());

		// Pi budgets output against this same window. Keep its catalogue unchanged.
		const window = read?.context_window?.(model.provider, model.id);

		const chosen = window
			? { ...model, contextWindow: window }
			: model;

		return { models, chosen, reasoning };
	};

	// Images shrunk so far, so each is resized once.
	const resized_images: ResizeCache = new Map();

	const model = bind_model(
		async (context, signal, on_text, on_thinking, audio) => {
			const { models, chosen, reasoning } = await resolve(!!audio);

			signal.throwIfAborted();

			const built = context(chosen);

			const events = models.stream(
				chosen,
				tools?.images?.().resize
					? await with_resized_images(built, resized_images)
					: built,
				{
					signal,
					toolChoice: 'auto',
					reasoning,
					onPayload: (payload) => request_reasoning_summary(payload),
					...(audio && audio_options(chosen, audio, active)),
				},
			);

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
		prepare_audio: (wav, target) =>
			prepare_audio(wav, target, active()),
		reply: (input) => model.reply(input),
		breakdown: (messages) => model.breakdown?.(messages),
		plan_compaction: compaction_plan,
		...side_methods(resolve, suggesting),
	};
}

export { create_live_model };

export { supports_audio } from './audio.ts';

export type { Caching, RequestSettings } from './request-options.ts';

export {
	default_role,
	read_role,
	role_path,
	save_role,
} from './role-file.ts';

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
} from './access.ts';

export {
	AuthFileError,
	default_auth_path,
	stored_secrets,
} from './auth-file.ts';

export {
	box_context,
	user_folder,
	type BoxCopy,
	type BoxPlace,
} from './box-context.ts';

export {
	agent_info,
	create_agent_source,
	load_agent_context,
	type AgentContext,
} from './agent-context.ts';

export {
	bind_model,
	ConfigurationError,
	type ModelReply,
	type Request,
} from './protocol.ts';

export { skill_prompt } from './skill-prompt.ts';

export type { ExtensionsInfo } from './extensions-prompt.ts';

export { built_in_tool_names, run_call } from './tools/dispatch.ts';

export { mask, redact } from './secrets.ts';

export type {
	AuthEvent,
	AuthInteraction,
	AuthPrompt,
	AuthType,
} from '@earendil-works/pi-ai';

export {
	decide_trust,
	open_trust_store,
	type SavedTrust,
	type TrustDecision,
	type TrustInput,
	type TrustStore,
} from './trust.ts';
