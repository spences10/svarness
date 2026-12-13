import {
	clampThinkingLevel,
	cleanupSessionResources,
	getSupportedThinkingLevels,
	InMemoryCredentialStore,
	type Api,
	type AuthInteraction,
	type AuthType,
	type Context,
	type Model,
	type ModelThinkingLevel,
	type Provider,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { ModelRuntime } from '@earendil-works/pi-coding-agent';
import {
	AuthFileError,
	default_auth_path,
	secure_auth_file,
} from './auth-file.ts';
import { ConfigurationError } from './protocol.ts';

// Subscription sign-ins we offer: only where the provider's terms allow
// use from third-party tools (pi-ai's metadata does not say). Sign-ins
// that are not subscriptions (e.g. OpenRouter) are always offered.
// - openai-codex: OpenAI's "Sign in with ChatGPT" lets ChatGPT plans be
//   used in third-party tools.
// Left out:
// - anthropic: Anthropic bans subscription OAuth in third-party harnesses
//   (enforced since April 2026).
// - github-copilot: officially supported only for OpenCode.
// - kimi-coding: Kimi limits it to Kimi CLI, Claude Code and Roo Code.
// - xai, meta: no published permission found.
// - openai (ChatGPT sign-in on the API provider): not yet decided.
export const allowed_subscription_sign_ins: ReadonlySet<string> =
	new Set<string>(['openai-codex']);

export type LoginMethod = { type: AuthType; label: string };

export type ProviderInfo = {
	id: string;
	name: string;
	methods: readonly LoginMethod[];
};

export type ModelInfo = {
	provider: string;
	id: string;
	name: string;
	context_window?: number;
	// Thinking levels the model accepts; empty when it does not reason.
	thinking: readonly ModelThinkingLevel[];
};

export type Selection = {
	provider?: string;
	model?: string;
	thinking?: string;
};

// Where a provider's credentials come from; never the secret itself.
export type CredentialSource = {
	provider: string;
	// 'stored' for auth.json, otherwise e.g. the environment variable name.
	source: string;
	type: AuthType;
};

export function login_methods(
	provider: Provider,
	allowed: ReadonlySet<string> = allowed_subscription_sign_ins,
): LoginMethod[] {
	const { apiKey: api_key, oauth } = provider.auth;
	const methods: LoginMethod[] = [];

	if (oauth && (!oauth.isSubscription || allowed.has(provider.id)))
		methods.push({
			type: 'oauth',
			label: oauth.loginLabel ?? `Sign in · ${oauth.name}`,
		});

	if (api_key?.login)
		methods.push({ type: 'api_key', label: api_key.name });

	return methods;
}

function model_info(model: Model<Api>): ModelInfo {
	return {
		provider: model.provider,
		id: model.id,
		name: model.name,
		context_window: model.contextWindow,
		thinking: model.reasoning
			? getSupportedThinkingLevels(model)
			: [],
	};
}

// Pi's session cache is process-wide. Two open runtimes can share a key.
const session_owners = new Map<string, number>();

function cleanup_if_unused(id: string) {
	if (session_owners.has(id)) return;

	try {
		cleanupSessionResources(id);
	} catch {
		// One provider's cleanup must not skip other sessions or token writes.
	}
}

function model_streams(runtime: ModelRuntime) {
	const sessions = new Set<string>();
	const stop = new AbortController();
	let closing: Promise<void> | undefined;

	function close() {
		stop.abort();

		for (const id of sessions) {
			const remaining = session_owners.get(id)! - 1;

			if (remaining) session_owners.set(id, remaining);
			else {
				session_owners.delete(id);
				cleanup_if_unused(id);
			}
		}

		return runtime.settleCredentialWrites();
	}

	return {
		stream(
			model: Model<Api>,
			context: Context,
			options: SimpleStreamOptions,
		) {
			stop.signal.throwIfAborted();
			const { sessionId: id, signal } = options;

			if (!id || options.cacheRetention === 'none')
				return runtime.streamSimple(model, context, options);

			const events = runtime.streamSimple(model, context, {
				...options,
				signal: signal
					? AbortSignal.any([signal, stop.signal])
					: stop.signal,
			});

			if (!sessions.has(id)) {
				sessions.add(id);
				session_owners.set(id, (session_owners.get(id) ?? 0) + 1);
			}

			// Don't wait for providers that ignore abort. A late finish can
			// put a socket back in Pi's cache after close or reload.
			const settled = () => {
				if (stop.signal.aborted) cleanup_if_unused(id);
			};

			void events.result().then(settled, settled);

			return events;
		},
		close: () => (closing ??= close()),
	};
}

export type ModelAccess = Awaited<
	ReturnType<typeof open_model_access>
>;

// pi's model runtime with svarness's own credential file. A file that fails
// the permission checks is not used: environment keys still work, and
// /login reports why it cannot store anything.
export async function open_model_access({
	auth_path = default_auth_path(),
	allowed = allowed_subscription_sign_ins,
}: {
	auth_path?: string;
	allowed?: ReadonlySet<string>;
} = {}) {
	let auth_error: string | undefined;

	try {
		secure_auth_file(auth_path);
	} catch (error) {
		auth_error =
			error instanceof AuthFileError
				? error.message
				: `Cannot prepare ${auth_path}.`;
	}

	const runtime = await ModelRuntime.create({
		...(auth_error
			? { credentials: new InMemoryCredentialStore() }
			: { authPath: auth_path }),
		modelsPath: null,
		refreshOnCreate: false,
	});

	const usable = (p: Provider) =>
		p.getModels().length > 0 && !!(p.auth.apiKey || allowed_oauth(p));

	const allowed_oauth = (p: Provider) =>
		p.auth.oauth &&
		(!p.auth.oauth.isSubscription || allowed.has(p.id));

	const writable = () => {
		if (auth_error) throw new ConfigurationError(auth_error);
	};

	async function source(
		id: string,
	): Promise<CredentialSource | undefined> {
		const provider = runtime.getProvider(id);

		if (!provider) return undefined;

		const stored = (await runtime.listCredentials()).find(
			(c) => c.providerId === id,
		);

		if (stored) {
			// A stored subscription sign-in we no longer offer is not used.
			if (stored.type === 'oauth' && !allowed_oauth(provider))
				return undefined;

			return { provider: id, source: 'stored', type: stored.type };
		}

		const check = await runtime.checkAuth(id).catch(() => undefined);

		return check
			? {
					provider: id,
					source: check.source ?? 'environment',
					type: check.type,
				}
			: undefined;
	}

	return {
		auth_path,
		auth_error,
		// Providers with tool-capable chat models and a way to authenticate.
		providers(): ProviderInfo[] {
			return runtime
				.getProviders()
				.filter(usable)
				.map((p) => ({
					id: p.id,
					name: p.name,
					methods: login_methods(p, allowed),
				}));
		},
		provider_name(id: string) {
			return runtime.getProvider(id)?.name ?? id;
		},
		// pi-ai's chat catalogue only lists models that support tool calls.
		models(provider: string): ModelInfo[] {
			return runtime.getModels(provider).map(model_info);
		},
		model(provider: string, id: string): ModelInfo | undefined {
			const model = runtime.getModel(provider, id);

			return model && model_info(model);
		},
		source,
		// Providers that can make requests now: stored or environment credentials.
		async configured(): Promise<CredentialSource[]> {
			const out: CredentialSource[] = [];

			for (const p of runtime.getProviders().filter(usable)) {
				const found = await source(p.id);

				if (found) out.push(found);
			}

			return out;
		},
		async stored() {
			return (await runtime.listCredentials()).map(
				(c) => c.providerId,
			);
		},
		async login(
			provider: string,
			type: AuthType,
			interaction: AuthInteraction,
		) {
			writable();
			const p = runtime.getProvider(provider);

			if (
				!p ||
				!login_methods(p, allowed).some((m) => m.type === type)
			)
				throw new ConfigurationError(
					`${provider} does not offer that sign-in here.`,
				);
			await runtime.login(provider, type, interaction, {
				agentName: 'svarness',
			});
		},
		async logout(provider: string) {
			writable();
			await runtime.logout(provider);
		},
		// The model and thinking level for a request.
		async resolve(selection: Selection) {
			const provider =
				selection.provider || (await this.configured())[0]?.provider;

			if (!provider)
				throw new ConfigurationError(
					'No model provider is set up. Use /login, or set a provider API key such as OPENAI_API_KEY.',
				);
			const name = this.provider_name(provider);

			if (!(await source(provider)))
				throw new ConfigurationError(
					`No credentials for ${name}. Use /login or set its API key environment variable.`,
				);

			if (!selection.model)
				throw new ConfigurationError(
					`Choose a model for ${name} with /model.`,
				);
			const model = runtime.getModel(provider, selection.model);

			if (!model)
				throw new ConfigurationError(
					`${name} has no model ${selection.model}. Choose one with /model.`,
				);

			const level = clampThinkingLevel(
				model,
				(selection.thinking || 'off') as ModelThinkingLevel,
			);

			return {
				model,
				reasoning:
					model.reasoning && level !== 'off' ? level : undefined,
			};
		},
		...model_streams(runtime),
		// Tests register a fake provider here.
		register(provider: Provider) {
			runtime.registerNativeProvider(provider);
		},
	};
}
