// A fake OAuth-protected MCP server with its own authorization server, on
// loopback, for tests: discovery, client registration, an authorize step
// the user approves at once, and the code exchange. Imported by tests only.
import type { JsonObject, JsonValue } from '@svarness/core';

const reply_json = (body: JsonValue, status = 200) =>
	Response.json(body, { status });

// What the fake MCP server answers, by method.
const results = new Map<string, JsonObject>([
	[
		'initialize',
		{
			protocolVersion: '2025-06-18',
			capabilities: { tools: {} },
			serverInfo: { name: 'fake', version: '1' },
		},
	],
	['tools/list', { tools: [{ name: 'echo', inputSchema: {} }] }],
]);

// One JSON-RPC answer of the fake MCP server.
function rpc(message: { id?: number; method: string }) {
	if (message.id === undefined)
		return new Response(null, { status: 202 });

	return reply_json({
		jsonrpc: '2.0',
		id: message.id,
		result: results.get(message.method) ?? {},
	});
}

export type FakeOAuthServer = {
	// The MCP endpoint.
	url: string;
	stop(): Promise<void>;
};

export function start_fake_oauth_server(): FakeOAuthServer {
	// Tokens the server accepts.
	const issued = new Set<string>();
	let codes = 0;
	let origin = '';

	async function handle(request: Request) {
		const url = new URL(request.url);

		switch (url.pathname) {
			case '/mcp': {
				if (request.method !== 'POST')
					return new Response(null, { status: 405 });

				const token = request.headers
					.get('authorization')
					?.replace(/^Bearer /, '');

				if (!token || !issued.has(token))
					return new Response(null, {
						status: 401,
						headers: {
							'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
						},
					});

				return rpc(await request.json());
			}

			case '/.well-known/oauth-protected-resource/mcp':
				return reply_json({
					resource: `${origin}/mcp`,
					authorization_servers: [origin],
				});
			case '/.well-known/oauth-authorization-server':
				return reply_json({
					issuer: origin,
					authorization_endpoint: `${origin}/authorize`,
					token_endpoint: `${origin}/token`,
					registration_endpoint: `${origin}/register`,
					response_types_supported: ['code'],
					code_challenge_methods_supported: ['S256'],
					token_endpoint_auth_methods_supported: ['none'],
				});
			case '/register':
				return reply_json(
					{ ...(await request.json()), client_id: 'client-1' },
					201,
				);
			case '/authorize': {
				// The user approves at once: back to the client with a code.
				const back = new URL(url.searchParams.get('redirect_uri')!);

				back.searchParams.set('code', `code-${++codes}`);
				back.searchParams.set(
					'state',
					url.searchParams.get('state')!,
				);

				return Response.redirect(back.href, 302);
			}

			case '/token': {
				const form = new URLSearchParams(await request.text());
				const access = `access-${form.get('code') ?? form.get('refresh_token')}`;

				issued.add(access);

				return reply_json({
					access_token: access,
					token_type: 'Bearer',
					refresh_token: `refresh-${codes}`,
					expires_in: 3600,
				});
			}

			default:
				return new Response('not found', { status: 404 });
		}
	}

	const server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		fetch: handle,
	});

	origin = `http://127.0.0.1:${server.port}`;

	return { url: `${origin}/mcp`, stop: () => server.stop(true) };
}
