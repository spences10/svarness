import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from 'node:http';
import { Readable } from 'node:stream';
import { ReadableStream as WebReadable } from 'node:stream/web';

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

	const init: RequestInit & { duplex?: 'half' } = {
		method: req.method,
		headers,
		signal,
	};

	if (req.method !== 'GET' && req.method !== 'HEAD') {
		const body = Readable.toWeb(req);

		if (!(body instanceof ReadableStream))
			throw new TypeError('Expected a web request stream.');

		init.body = body;
		init.duplex = 'half';
	}

	return new Request(new URL(req.url ?? '/', `http://${host}`), init);
}

function write_response(res: ServerResponse, response: Response) {
	res.writeHead(
		response.status,
		Object.fromEntries(response.headers),
	);

	if (!response.body) {
		res.end();

		return;
	}

	if (!(response.body instanceof WebReadable))
		throw new TypeError('Expected a web response stream.');

	const body = Readable.fromWeb(response.body);

	res.on('close', () => body.destroy());
	res.flushHeaders();
	body.on('error', () => res.destroy());
	body.pipe(res);
}

export async function listen(
	handler: (req: Request) => Promise<Response>,
) {
	const server = createServer(async (req, res) => {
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

	const address = server.address();

	if (!(address instanceof Object)) {
		server.close();
		throw new Error('The server has no port.');
	}

	return {
		port: address.port,
		stop() {
			server.close();
			server.closeAllConnections();
		},
	};
}
