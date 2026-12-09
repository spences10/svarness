// Serves a Fetch-style handler (a Request in, a Response out) with
// node:http, and hands WebSocket upgrades to `ws`. The browser twin's
// routes are written once as Request to Response; this is the only place
// that knows about Node's req and res.
import {
	createServer,
	ServerResponse,
	type IncomingMessage,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable, type Duplex } from 'node:stream';
import type { ReadableStream as WebReadable } from 'node:stream/web';
import { WebSocketServer, type WebSocket } from 'ws';

// Takes over the connection for a WebSocket: `accept` gets the socket once
// the handshake is done. False when the request was not an upgrade.
export type Upgrade = (
	accept: (socket: WebSocket) => void,
) => boolean;

// A Response to send, or nothing once an upgrade took the connection.
export type Handler = (
	req: Request,
	upgrade: Upgrade,
) => Response | undefined | Promise<Response | undefined>;

export type HttpServer = {
	port: number;
	// Closes every connection, streams included.
	stop(): Promise<void>;
};

// The request's own Host header is kept for the handler to check.
function to_request(
	req: IncomingMessage,
	port: number,
	signal: AbortSignal,
) {
	const host = req.headers.host ?? `127.0.0.1:${port}`;
	const headers = new Headers();

	for (const [name, value] of Object.entries(req.headers))
		if (value !== undefined)
			headers.set(
				name,
				Array.isArray(value) ? value.join(', ') : value,
			);

	const bodiless = req.method === 'GET' || req.method === 'HEAD';

	// SAFETY: Node's web stream type and the DOM's differ only in name, and
	// `duplex` is the field Node's fetch needs for a streamed body.

	return new Request(new URL(req.url ?? '/', `http://${host}`), {
		method: req.method,
		headers,
		signal,
		...(!bodiless && {
			body: Readable.toWeb(req) as WebReadable<Uint8Array>,
			duplex: 'half',
		}),
	} as RequestInit);
}

// Writes `response`, streaming its body until the client goes.
function write_response(res: ServerResponse, response: Response) {
	const headers: Record<string, string | string[]> = {};

	for (const [name, value] of response.headers) headers[name] = value;

	const cookies = response.headers.getSetCookie();

	if (cookies.length) headers['set-cookie'] = cookies;
	res.writeHead(response.status, headers);

	if (!response.body) {
		res.end();

		return;
	}

	// SAFETY: the same stream under Node's type name.
	const body = Readable.fromWeb(response.body as WebReadable);

	res.on('close', () => body.destroy());
	res.flushHeaders();
	body.on('error', () => res.destroy());
	body.pipe(res);
}

export async function listen(
	handler: Handler,
	options: { hostname: string; max_frame: number },
): Promise<HttpServer> {
	const sockets = new WebSocketServer({
		noServer: true,
		maxPayload: options.max_frame,
	});

	// SAFETY: the server listens on a TCP port, so its address is not a pipe.
	const port = () => (server.address() as AddressInfo).port;

	const server = createServer((req, res) => {
		const abort = new AbortController();

		res.on('close', () => abort.abort());

		void (async () => {
			let request: Request;

			try {
				request = to_request(req, port(), abort.signal);
			} catch {
				res.writeHead(400).end();

				return;
			}

			try {
				const response = await handler(request, () => false);

				if (response) write_response(res, response);
			} catch {
				if (res.headersSent) res.destroy();
				else res.writeHead(500).end();
			}
		})();
	});

	// An upgrade runs the same handler. A refusal is written to the raw
	// socket as an ordinary response.
	server.on('upgrade', (req, socket: Duplex, head) => {
		const abort = new AbortController();
		const res = new ServerResponse(req);

		socket.on('close', () => abort.abort());
		// SAFETY: a socket given with an upgrade is a net.Socket.
		res.assignSocket(socket as never);

		void (async () => {
			try {
				const response = await handler(
					to_request(req, port(), abort.signal),
					(accept) => {
						sockets.handleUpgrade(req, socket, head, accept);

						return true;
					},
				);

				if (response) {
					res.on('finish', () => socket.end());
					write_response(res, response);
				}
			} catch {
				socket.destroy();
			}
		})();
	});

	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, options.hostname, () => {
			server.off('error', reject);
			resolve();
		});
	});

	return {
		port: port(),
		stop() {
			for (const socket of sockets.clients) socket.close();

			return new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			});
		},
	};
}
