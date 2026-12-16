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
	type Models,
	type ModelThinkingLevel,
	type Provider,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import { AuthFileError, default_auth_path } from './auth-file.ts';
import { file_credentials } from './credentials.ts';
import { ConfigurationError } from './protocol.ts';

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
	thinking: readonly ModelThinkingLevel[];
};

export type Selection = {
	provider?: string;
	model?: string;
	thinking?: string;
};

export type CredentialSource = {
	provider: string;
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

const session_owners = new Map<string, number>();

function cleanup_if_unused(id: string) {
	if (session_owners.has(id)) return;

	try {
		cleanupSessionResources(id);
	} catch {}
}

function model_streams(runtime: Models, settle: () => Promise<void>) {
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

		return settle();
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

export async function open_model_access({
	auth_path = default_auth_path(),
	allowed = allowed_subscription_sign_ins,
}: {
	auth_path?: string;
	allowed?: ReadonlySet<string>;
} = {}) {
	let auth_error: string | undefined;
	let file: ReturnType<typeof file_credentials> | undefined;

	try {
		file = file_credentials(auth_path);
	} catch (error) {
		auth_error =
			error instanceof AuthFileError
				? error.message
				: `Cannot prepare ${auth_path}.`;
	}

	const credentials = file?.store ?? new InMemoryCredentialStore();
	const runtime = builtinModels({ credentials });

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
		accounts = credentials.list(),
	): Promise<CredentialSource | undefined> {
		const provider = runtime.getProvider(id);
		const stored = (await accounts).find((c) => c.providerId === id);

		if (!provider) return undefined;

		if (stored) {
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
		models(provider: string): ModelInfo[] {
			return runtime.getModels(provider).map(model_info);
		},
		model(provider: string, id: string): ModelInfo | undefined {
			const model = runtime.getModel(provider, id);

			return model && model_info(model);
		},
		source: (id: string) => source(id),
		async configured(): Promise<CredentialSource[]> {
			const out: CredentialSource[] = [];
			const accounts = credentials.list();

			for (const p of runtime.getProviders().filter(usable)) {
				const found = await source(p.id, accounts);

				if (found) out.push(found);
			}

			return out;
		},
		async stored() {
			return (await credentials.list()).map((c) => c.providerId);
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
		...model_streams(runtime, async () => file?.settle()),
		register(provider: Provider) {
			runtime.setProvider(provider);
		},
	};
}
