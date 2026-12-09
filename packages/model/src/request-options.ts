import type {
	Api,
	Model,
	SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { ProxyAgent } from 'undici';
import type { ModelAccess } from './access.ts';

// How model requests are made. A field left absent is the provider's
// (Pi's) own default.
export type RequestSettings = {
	// Wait this long for a provider's response before the request fails.
	timeout_ms?: number;
	// Retries after a failed request, made by the provider's client.
	max_retries?: number;
	// Longest reply, thinking included; never above the model's own limit.
	max_tokens?: number;
	// Proxy URL for model requests.
	proxy?: string;
};

// One agent per proxy URL, so requests share its connections.
const proxy_agents = new Map<string, ProxyAgent>();

// Node's fetch has no `proxy` option; it takes an undici dispatcher
// (Node bundles undici 8, as the catalog does).
function proxied_fetch(proxy: string) {
	let agent = proxy_agents.get(proxy);

	if (!agent) {
		agent = new ProxyAgent(proxy);
		proxy_agents.set(proxy, agent);
	}

	const dispatcher = agent;

	// SAFETY: `dispatcher` is undici's own init field; the DOM RequestInit
	// type does not list it.
	return (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
		fetch(input, { ...init, dispatcher } as RequestInit);
}

// The stream options these settings stand for. Pi's `env` carries the
// proxy for the providers that read it there (Bedrock, Codex WebSocket);
// `fetch` carries it for the rest.
export function request_options(
	settings: RequestSettings,
	chosen: Pick<Model<Api>, 'maxTokens'>,
): SimpleStreamOptions {
	const { timeout_ms, max_retries, max_tokens } = settings;
	const proxy = settings.proxy?.trim();

	return {
		...(timeout_ms !== undefined && { timeoutMs: timeout_ms }),
		...(max_retries !== undefined && { maxRetries: max_retries }),
		...(max_tokens !== undefined && {
			maxTokens: Math.min(max_tokens, chosen.maxTokens),
		}),
		...(proxy && {
			env: { HTTP_PROXY: proxy, HTTPS_PROXY: proxy },
			fetch: proxied_fetch(proxy),
		}),
	};
}

// How a request is cached by the provider: `session` is the id of the
// conversation it belongs to (Pi sends it as the cache key), `retention`
// how long the provider keeps the prompt. Off drops the id too.
export type Caching = {
	session?: string;
	retention: 'none' | 'short' | 'long';
};

// The model access with these settings under every request made through
// it: replies, suggestions, names and summaries. Both are read at each
// request. Options a request sets itself win, so a side request keeps its
// own reply length.
export function with_request_settings(
	models: ModelAccess,
	read: {
		requests?: () => RequestSettings;
		caching?: () => Caching;
	},
): ModelAccess {
	return {
		...models,
		stream: (model, context, options) => {
			const { session, retention } = read.caching?.() ?? {};

			return models.stream(model, context, {
				...request_options(read.requests?.() ?? {}, model),
				...options,
				...(session &&
					retention !== 'none' && { sessionId: session }),
				...(retention && { cacheRetention: retention }),
			});
		},
	};
}
