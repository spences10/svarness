import {
	Agent as HttpAgent,
	request as http_request,
} from 'node:http';
import {
	Agent as HttpsAgent,
	request as https_request,
} from 'node:https';
import type { Readable } from 'node:stream';
import {
	createBrotliDecompress,
	createGunzip,
	createInflate,
} from 'node:zlib';

// `fetch` over node:http and node:https, for what the built-in `fetch`
// cannot do: reach a Unix socket, go through a proxy chosen per request,
// or wait on a reply with no timeout. Node's `fetch` gives up on a reply
// that sends no headers, or no body bytes, for 5 minutes; these requests
// set no timeout of their own, so only the caller's `signal` ends them.
// A redirect is returned as the reply it is, not followed.

export type NodeFetchOptions = {
	/** Connect to this Unix socket instead of the URL's host. */
	socket_path?: string;
	/** Carries the request, for a proxy. Default: Node's global agents. */
	agents?: { http?: HttpAgent; https?: HttpsAgent };
};

const decoders = new Map([
	['gzip', createGunzip],
	['x-gzip', createGunzip],
	['deflate', createInflate],
	['br', createBrotliDecompress],
]);

// A reply has no body when its status says so; `Response` refuses one.
const no_body = (status: number) =>
	status === 204 || status === 205 || status === 304;

// The reply body as a web stream; an error on the node stream (an abort,
// a dropped connection) errors the web stream.
function web_stream(source: Readable, signal: AbortSignal) {
	const chunks = source[Symbol.asyncIterator]();

	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			// As `fetch` does, fail with the signal's own reason when it aborted.
			try {
				const next = await chunks.next();

				if (next.done) controller.close();
				else controller.enqueue(next.value);
			} catch (error) {
				throw signal.aborted ? signal.reason : error;
			}
		},
		cancel() {
			source.destroy();
		},
	});
}

/** The part of `fetch` svarness uses, over node:http. */
export async function node_fetch(
	input: string | URL | Request,
	init?: RequestInit,
	options: NodeFetchOptions = {},
): Promise<Response> {
	const request = new Request(input, init);
	request.signal.throwIfAborted();

	const url = new URL(request.url);
	const secure = url.protocol === 'https:';

	if (!secure && url.protocol !== 'http:')
		throw new TypeError(`Unsupported protocol ${url.protocol}`);

	const headers = new Headers(request.headers);

	const body =
		request.body === null
			? undefined
			: Buffer.from(await request.arrayBuffer());

	if (!headers.has('accept-encoding'))
		headers.set('accept-encoding', 'gzip, deflate, br');

	if (body) headers.set('content-length', String(body.byteLength));

	const agent = secure ? options.agents?.https : options.agents?.http;

	const send = secure ? https_request : http_request;

	return new Promise<Response>((resolve, reject) => {
		const req = send(
			url,
			{
				method: request.method,
				headers: Object.fromEntries(headers),
				signal: request.signal,
				...(options.socket_path && {
					socketPath: options.socket_path,
				}),
				...(agent && { agent }),
			},
			(res) => {
				const status = res.statusCode ?? 502;
				const reply_headers = new Headers();

				for (const [name, value] of Object.entries(res.headers))
					for (const one of [value ?? []].flat())
						reply_headers.append(name, one);

				// HEAD, a status with no body and an empty body have nothing to decode.
				const empty =
					request.method === 'HEAD' ||
					no_body(status) ||
					reply_headers.get('content-length') === '0';

				const decode = empty
					? undefined
					: decoders.get(
							reply_headers.get('content-encoding') ?? '',
						)?.();

				if (decode) {
					reply_headers.delete('content-encoding');
					reply_headers.delete('content-length');
					// An abort or a dropped connection ends the body with an error.
					res.once('error', (error) => decode.destroy(error));
				}

				resolve(
					new Response(
						no_body(status)
							? null
							: web_stream(
									decode ? res.pipe(decode) : res,
									request.signal,
								),
						{
							status,
							statusText: res.statusMessage,
							headers: reply_headers,
						},
					),
				);

				if (no_body(status)) res.resume();
			},
		);

		// As `fetch` does, fail with the signal's own reason when it aborted.
		req.once('error', (error) =>
			reject(request.signal.aborted ? request.signal.reason : error),
		);

		req.end(body);
	});
}

// One agent pair per proxy URL, kept alive so requests reuse its
// connections (and, for https, its CONNECT tunnels).
const proxy_agents = new Map<
	string,
	{ http: HttpAgent; https: HttpsAgent }
>();

/**
 * A `fetch` that goes through the proxy at `proxy`, an http:// or
 * https:// URL (a password in it is sent as Basic credentials). Node's own
 * `Agent` does the tunnelling: plain http through the proxy, https
 * through a CONNECT. Nothing is read from the environment, so changing
 * the proxy takes effect on the next call without a restart.
 */
export function proxied_fetch(proxy: string): typeof fetch {
	// Node's Agent sends a proxy URL it does not understand straight to the
	// host, so refuse one before any request is made. The error never
	// repeats the value, which may hold a password.
	if (
		!URL.canParse(proxy) ||
		!['http:', 'https:'].includes(new URL(proxy).protocol)
	)
		throw new TypeError(
			'The HTTP proxy setting must be an http:// or https:// URL.',
		);

	let agents = proxy_agents.get(proxy);

	if (!agents) {
		const env = { HTTP_PROXY: proxy, HTTPS_PROXY: proxy };

		agents = {
			http: new HttpAgent({ proxyEnv: env, keepAlive: true }),
			https: new HttpsAgent({ proxyEnv: env, keepAlive: true }),
		};

		proxy_agents.set(proxy, agents);
	}

	const kept = agents;

	return (input, init) => node_fetch(input, init, { agents: kept });
}
