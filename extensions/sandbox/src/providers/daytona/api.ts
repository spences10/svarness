import * as v from 'valibot';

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

export const daytona_ignored_schema = v.unknown();

const failure_schema = v.object({ message: v.string() });

export type DaytonaFetch = (
	url: URL,
	init: RequestInit,
) => Promise<Response>;

export type DaytonaRequestOptions = {
	body?: object;
	bytes?: Uint8Array;
	query?: Record<string, string | undefined>;
	signal?: AbortSignal;
	base?: string;
	no_idle_timeout?: boolean;
};

export type DaytonaApi = {
	request<Schema extends v.GenericSchema>(
		method: string,
		path: string,
		schema: Schema,
		options?: DaytonaRequestOptions,
	): Promise<v.InferOutput<Schema>>;
	bytes(
		method: string,
		path: string,
		options?: DaytonaRequestOptions,
	): Promise<Uint8Array>;
};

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

async function failure_text(response: Response) {
	const text = await response.text().catch(() => '');
	let parsed: unknown;

	try {
		parsed = JSON.parse(text);
	} catch {}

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
	patient_fetch?: DaytonaFetch;
}): DaytonaApi {
	const { api_key, fetch: send = fetch } = options;

	const patient = options.patient_fetch ?? options.fetch;

	const api_url = (options.api_url ?? default_api_url).replace(
		/\/$/,
		'',
	);

	const scrub = (text: string) => text.replaceAll(api_key, '[key]');

	async function call(
		method: string,
		path: string,
		request: DaytonaRequestOptions,
	) {
		const url = new URL(`${request.base ?? api_url}${path}`);

		for (const [key, value] of Object.entries(request.query ?? {}))
			if (value !== undefined) url.searchParams.set(key, value);

		const sender = request.no_idle_timeout ? patient : send;

		if (!sender)
			throw new Error('Daytona commands need fetch_no_idle_timeout.');

		const response = await sender(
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
