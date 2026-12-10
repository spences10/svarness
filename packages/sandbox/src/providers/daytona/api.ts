// Daytona's REST API called with `fetch`: the sandbox API at `api_url`
// and each sandbox's toolbox (commands and files) behind the toolbox
// proxy. Paths and fields are those `@daytona/sdk` sends
// (`@daytona/api-client`, `@daytona/toolbox-api-client`).
import { node_fetch } from '@svarness/http';
import * as v from 'valibot';

/** What svarness reads of a Daytona sandbox. */
// Daytona sends null for these on a sandbox that has nothing to report
// (`errorReason` of a sandbox that started, `labels`, the proxy url), so
// both null and absent must read as "nothing".
export const daytona_sandbox_schema = v.object({
	id: v.string(),
	name: v.string(),
	state: v.optional(v.nullable(v.string())),
	errorReason: v.optional(v.nullable(v.string())),
	labels: v.optional(v.nullable(v.record(v.string(), v.string()))),
	toolboxProxyUrl: v.optional(v.nullable(v.string())),
});

export type DaytonaRemote = v.InferOutput<
	typeof daytona_sandbox_schema
>;

/** One page of `GET /sandbox`; older servers return a bare array. */
export const daytona_page_schema = v.union([
	v.array(daytona_sandbox_schema),
	v.object({
		items: v.array(daytona_sandbox_schema),
		nextCursor: v.optional(v.nullable(v.string())),
	}),
]);

export const daytona_proxy_schema = v.object({ url: v.string() });

export const daytona_execute_schema = v.object({
	exitCode: v.optional(v.number()),
	code: v.optional(v.number()),
	result: v.optional(v.string()),
});

/** A reply svarness does not read. */
export const daytona_ignored_schema = v.unknown();

const failure_schema = v.object({ message: v.string() });

/** The part of `fetch` the provider uses; tests pass their own. */
export type DaytonaFetch = (
	url: URL,
	init: RequestInit,
) => Promise<Response>;

export type DaytonaRequestOptions = {
	/** Sent as JSON. */
	body?: object;
	/** Sent as the raw body. */
	bytes?: Uint8Array;
	/** Absent values are left out. */
	query?: Record<string, string | undefined>;
	signal?: AbortSignal;
	/** An absolute toolbox URL in place of the API's. */
	base?: string;
	/** Lets a request wait as long as a command runs. */
	no_idle_timeout?: boolean;
};

export type DaytonaApi = {
	/** Sends a request and parses its JSON reply with `schema`. */
	request<Schema extends v.GenericSchema>(
		method: string,
		path: string,
		schema: Schema,
		options?: DaytonaRequestOptions,
	): Promise<v.InferOutput<Schema>>;
	/** Sends a request and returns its reply's bytes. */
	bytes(
		method: string,
		path: string,
		options?: DaytonaRequestOptions,
	): Promise<Uint8Array>;
};

/** A failed request, with its HTTP status. Never holds the key. */
export class DaytonaError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = 'DaytonaError';
		this.status = status;
	}
}

export const is_daytona_missing = (cause: unknown) =>
	cause instanceof DaytonaError && cause.status === 404;

const default_api_url = 'https://app.daytona.io/api';

/** Daytona's error body says what was wrong in `message`. */
async function failure_text(response: Response) {
	const text = await response.text().catch(() => '');
	let parsed: unknown;

	try {
		parsed = JSON.parse(text);
	} catch {
		/* not JSON */
	}

	const failure = v.safeParse(failure_schema, parsed);

	return failure.success
		? failure.output.message
		: text.slice(0, 500);
}

function request_init(
	method: string,
	api_key: string,
	options: DaytonaRequestOptions,
) {
	const headers = new Headers({ Authorization: `Bearer ${api_key}` });

	const init: RequestInit = {
		method,
		headers,
		signal: options.signal,
	};

	if (options.bytes) {
		headers.set('Content-Type', 'application/octet-stream');
		init.body = new Uint8Array(options.bytes);
	} else if (options.body) {
		headers.set('Content-Type', 'application/json');
		init.body = JSON.stringify(options.body);
	}

	return init;
}

export function daytona_api(options: {
	api_key: string;
	api_url?: string;
	fetch?: DaytonaFetch;
	/** For a request that waits as long as a command runs; tests pass their own. */
	patient_fetch?: DaytonaFetch;
}): DaytonaApi {
	const { api_key, fetch: send = fetch } = options;

	// Node's fetch gives up on a reply that sends nothing for 5 minutes; a
	// command can run longer, so it goes over node:https, which does not.
	const patient =
		options.patient_fetch ?? options.fetch ?? node_fetch;

	const api_url = (options.api_url ?? default_api_url).replace(
		/\/$/,
		'',
	);

	// The key goes in one header and nowhere else; an error that repeats
	// it loses it here.
	const scrub = (text: string) => text.replaceAll(api_key, '[key]');

	async function call(
		method: string,
		path: string,
		request: DaytonaRequestOptions,
	) {
		const url = new URL(`${request.base ?? api_url}${path}`);

		for (const [key, value] of Object.entries(request.query ?? {}))
			if (value !== undefined) url.searchParams.set(key, value);

		const response = await (request.no_idle_timeout ? patient : send)(
			url,
			request_init(method, api_key, request),
		);

		if (response.ok) return response;

		const reason =
			response.status === 401
				? 'the API key was refused'
				: scrub(await failure_text(response));

		throw new DaytonaError(
			`Daytona ${method} ${path} failed (${response.status}): ${reason}`,
			response.status,
		);
	}

	return {
		async request(method, path, schema, request = {}) {
			const text = await (await call(method, path, request)).text();

			const parsed = v.safeParse(
				schema,
				text ? JSON.parse(text) : undefined,
			);

			if (!parsed.success)
				throw new Error(
					`Daytona ${method} ${path} sent a reply svarness cannot read: ${v.summarize(parsed.issues)}`,
				);

			return parsed.output;
		},
		async bytes(method, path, request = {}) {
			const response = await call(method, path, request);

			return new Uint8Array(await response.arrayBuffer());
		},
	};
}
