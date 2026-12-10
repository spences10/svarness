import { expect, test } from 'vite-plus/test';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import {
	createServer,
	type IncomingMessage,
	type Server,
	type ServerResponse,
} from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { node_fetch, proxied_fetch } from './index.ts';

async function serve(
	handle: (req: IncomingMessage, res: ServerResponse) => void,
) {
	const server: Server = createServer(handle);
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');

	return server;
}

function port(server: Server) {
	const address = server.address();

	if (!(address instanceof Object))
		throw new Error('The server has no port.');

	return address.port;
}

test('a request over a Unix socket reaches the server and its reply comes back', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-http-'));
	const path = join(dir, 'peer.sock');
	const seen: string[] = [];

	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on('data', (chunk: Buffer) => chunks.push(chunk));

		req.on('end', () => {
			seen.push(
				`${req.method} ${req.url} ${Buffer.concat(chunks).toString()} ${req.headers.connection}`,
			);

			res
				.writeHead(201, { 'x-reply': 'yes' })
				.end(JSON.stringify({ ok: true }));
		});
	});

	server.listen(path);
	await once(server, 'listening');

	try {
		const reply = await node_fetch(
			'http://localhost/hello?x=1',
			{
				method: 'POST',
				body: 'ping',
				headers: { connection: 'close' },
			},
			{ socket_path: path },
		);

		expect(reply.status).toBe(201);
		expect(reply.headers.get('x-reply')).toBe('yes');
		expect(await reply.json()).toEqual({ ok: true });
		expect(seen).toEqual(['POST /hello?x=1 ping close']);
	} finally {
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test('a Unix socket nobody listens on fails with ECONNREFUSED', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-http-'));

	try {
		await expect(
			node_fetch(
				'http://localhost/',
				{},
				{
					socket_path: join(dir, 'gone.sock'),
				},
			),
		).rejects.toMatchObject({
			code: expect.stringMatching(/ENOENT|ECONNREFUSED/),
		});
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('an abort ends a request that is waiting for its reply', async () => {
	const server = await serve(() => {
		/* never answers */
	});

	try {
		const controller = new AbortController();

		const waiting = node_fetch(`http://127.0.0.1:${port(server)}/`, {
			signal: controller.signal,
		});

		setTimeout(() => controller.abort(new Error('stop')), 20);
		await expect(waiting).rejects.toThrow('stop');
	} finally {
		server.closeAllConnections();
		server.close();
	}
});

test('an abort ends a body that is still arriving', async () => {
	const server = await serve((_req, res) => {
		res.writeHead(200).write('first');
	});

	try {
		const controller = new AbortController();

		const reply = await node_fetch(
			`http://127.0.0.1:${port(server)}/`,
			{
				signal: controller.signal,
			},
		);

		const reading = reply.text();
		setTimeout(() => controller.abort(new Error('stop')), 20);
		await expect(reading).rejects.toBeDefined();
	} finally {
		server.closeAllConnections();
		server.close();
	}
});

test('a gzip reply is decoded as built-in fetch would', async () => {
	const server = await serve((_req, res) => {
		res
			.writeHead(200, { 'content-encoding': 'gzip' })
			.end(gzipSync('squeezed'));
	});

	try {
		const reply = await node_fetch(
			`http://127.0.0.1:${port(server)}/`,
		);

		expect(await reply.text()).toBe('squeezed');
		expect(reply.headers.get('content-encoding')).toBeNull();
	} finally {
		server.close();
	}
});

// The proxy sees the request line a proxy needs: the whole URL of the
// target, which never listens here.
test('proxied_fetch sends a request through the proxy and not to the host', async () => {
	const seen: string[] = [];

	const proxy = await serve((req, res) => {
		seen.push(
			`${req.method} ${req.url} ${req.headers['proxy-authorization']}`,
		);
		res.end('from the proxy');
	});

	try {
		const send = proxied_fetch(
			`http://user:pass@127.0.0.1:${port(proxy)}`,
		);

		const reply = await send('http://target.invalid/v1/chat', {
			method: 'POST',
			body: '{}',
		});

		expect(await reply.text()).toBe('from the proxy');

		expect(seen).toEqual([
			`POST http://target.invalid/v1/chat Basic ${btoa('user:pass')}`,
		]);
	} finally {
		proxy.close();
	}
});

test('proxied_fetch asks the proxy to CONNECT for an https host', async () => {
	const connects: string[] = [];
	const proxy = await serve(() => {});

	proxy.on('connect', (req, socket) => {
		connects.push(req.url ?? '');
		socket.destroy();
	});

	try {
		await expect(
			proxied_fetch(`http://127.0.0.1:${port(proxy)}`)(
				'https://secure.invalid/v1',
			),
		).rejects.toBeDefined();

		expect(connects).toEqual(['secure.invalid:443']);
	} finally {
		proxy.close();
	}
});
