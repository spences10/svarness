import type {
	Api,
	Model,
	SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { proxied_fetch } from '@svarness/http';
import type { ModelAccess } from './access.ts';

export type RequestSettings = {
	timeout_ms?: number;
	max_retries?: number;
	max_tokens?: number;
	proxy?: string;
};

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

export type Caching = {
	session?: string;
	retention: 'none' | 'short' | 'long';
};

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
