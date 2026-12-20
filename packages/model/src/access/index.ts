import {
	clampThinkingLevel,
	cleanupSessionResources,
	getSupportedThinkingLevels,
	InMemoryCredentialStore,
	type Api,
	type AuthInteraction,
	type AuthType,
	type Context,
	type CredentialStore,
	type Model,
	type Models,
	type ModelThinkingLevel,
	type Provider,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import { ConfigurationError } from '../protocol.ts';
import { AuthFileError, default_auth_path } from './auth-file.ts';
import { file_credentials } from './credentials.ts';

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

export function login_methods(provider: Provider): LoginMethod[] {
	const { apiKey: api_key, oauth } = provider.auth;
	const methods: LoginMethod[] = [];

	if (oauth)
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

function provider_access(
	runtime: Models,
	credentials: CredentialStore,
	auth_error: string | undefined,
) {
	const usable = (p: Provider) =>
		p.getModels().length > 0 && !!(p.auth.apiKey || p.auth.oauth);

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

		if (stored)
			return { provider: id, source: 'stored', type: stored.type };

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
		providers(): ProviderInfo[] {
			return runtime
				.getProviders()
				.filter(usable)
				.map((p) => ({
					id: p.id,
					name: p.name,
					methods: login_methods(p),
				}));
		},
		provider_name(id: string) {
			return runtime.getProvider(id)?.name ?? id;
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

			if (!p || !login_methods(p).some((m) => m.type === type))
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
	};
}

export type ModelAccess = Awaited<
	ReturnType<typeof open_model_access>
>;

export async function open_model_access({
	auth_path = default_auth_path(),
}: {
	auth_path?: string;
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
	const providers = provider_access(runtime, credentials, auth_error);

	return {
		auth_path,
		auth_error,
		...providers,
		models(provider: string): ModelInfo[] {
			return runtime.getModels(provider).map(model_info);
		},
		model(provider: string, id: string): ModelInfo | undefined {
			const model = runtime.getModel(provider, id);

			return model && model_info(model);
		},
		async check_selection(selection: Selection) {
			const provider =
				selection.provider ||
				(await providers.configured())[0]?.provider;

			if (!provider)
				return {
					missing: 'credentials' as const,
					message:
						'No model provider is set up. Use /login, or set a provider API key such as OPENAI_API_KEY.',
				};
			const name = providers.provider_name(provider);

			if (!(await providers.source(provider)))
				return {
					missing: 'credentials' as const,
					message: `No credentials for ${name}. Use /login or set its API key environment variable.`,
				};

			if (!selection.model)
				return {
					missing: 'model' as const,
					message: `Choose a model for ${name} with /model.`,
				};
			const model = runtime.getModel(provider, selection.model);

			if (!model)
				return {
					missing: 'model' as const,
					message: `${name} has no model ${selection.model}. Choose one with /model.`,
				};

			return { model };
		},
		async resolve(selection: Selection) {
			const result = await this.check_selection(selection);

			if (result.missing)
				throw new ConfigurationError(result.message);
			const { model } = result;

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
