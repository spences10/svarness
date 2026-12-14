import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadable } from 'node:stream/web';

function to_request(
	req: IncomingMessage,
	host: string,
	signal: AbortSignal,
) {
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
	res.writeHead(
		response.status,
		Object.fromEntries(response.headers),
	);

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
	handler: (req: Request) => Promise<Response>,
) {
	const server = createServer(async (req, res) => {
		// A rebinding request can reach loopback with an unrelated Host.
		const host = req.headers.host?.toLowerCase();
		const port = req.socket.localPort;

		if (
			host !== `127.0.0.1:${port}` &&
			host !== `localhost:${port}`
		) {
			res.writeHead(403).end();

			return;
		}

		const abort = new AbortController();
		res.on('close', () => abort.abort());
		let request: Request;

		try {
			request = to_request(req, host, abort.signal);
		} catch {
			res.writeHead(400).end();

			return;
		}

		try {
			write_response(res, await handler(request));
		} catch {
			if (res.headersSent) res.destroy();
			else res.writeHead(500).end();
		}
	});

	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			server.off('error', reject);
			resolve();
		});
	});

	return {
		// SAFETY: the server listens on a TCP port, so its address is not a pipe.
		port: (server.address() as AddressInfo).port,
		stop() {
			server.close();
			server.closeAllConnections();
		},
	};
}
