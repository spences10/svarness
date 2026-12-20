import type {
	Api,
	Model,
	SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { proxied_fetch } from '@svarness/http';
import * as v from 'valibot';
import type { ModelAccess } from '../access/index.ts';

export type RequestSettings = {
	codex_fast?: boolean;
	timeout_ms?: number;
	max_retries?: number;
	max_tokens?: number;
	proxy?: string;
};

export function transport_options(settings: RequestSettings) {
	const { timeout_ms, max_retries } = settings;
	const proxy = settings.proxy?.trim();

	return {
		...(timeout_ms !== undefined && { timeoutMs: timeout_ms }),
		...(max_retries !== undefined && { maxRetries: max_retries }),
		...(proxy && {
			env: { HTTP_PROXY: proxy, HTTPS_PROXY: proxy },
			fetch: proxied_fetch(proxy),
		}),
	};
}

export function request_options(
	settings: RequestSettings,
	chosen: Pick<Model<Api>, 'maxTokens'>,
): SimpleStreamOptions {
	const { max_tokens } = settings;

	return {
		...transport_options(settings),
		...(max_tokens !== undefined && {
			maxTokens: Math.min(max_tokens, chosen.maxTokens),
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

			const settings = read.requests?.() ?? {};

			const stream: SimpleStreamOptions = {
				...request_options(settings, model),
				...options,
				...(session &&
					retention !== 'none' && { sessionId: session }),
				...(retention && { cacheRetention: retention }),
			};

			// Pi's streamSimple forwards onPayload but not the Codex serviceTier option.
			if (settings.codex_fast && model.provider === 'openai-codex') {
				stream.onPayload = async (payload, chosen) => {
					const body =
						(await options.onPayload?.(payload, chosen)) ?? payload;

					return v.is(v.object({ model: v.string() }), body)
						? { ...body, service_tier: 'priority' }
						: body;
				};
			}

			return models.stream(model, context, stream);
		},
	};
}
