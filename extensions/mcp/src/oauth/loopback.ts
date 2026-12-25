import { once } from 'node:events';
import { createServer } from 'node:http';
import type { McpOAuthSettings } from '../config.ts';
import type { Discovery } from './discovery.ts';
import type { McpSignInUi } from './index.ts';
import type { McpOAuthState } from './store.ts';

export class McpSignInCancelledError extends Error {
	constructor() {
		super('Sign-in cancelled');
		this.name = 'McpSignInCancelledError';
	}
}

type Issuer = Pick<
	NonNullable<Discovery['authorizationServerMetadata']>,
	'issuer' | 'authorization_response_iss_parameter_supported'
>;

function authorization_code(url: URL, issuer?: Issuer) {
	const params = url.searchParams;
	const error = params.get('error');

	if (error)
		throw new Error(params.get('error_description') ?? error);

	const code = params.get('code');

	if (!code)
		throw new Error(
			'The redirect URL does not contain an authorization code',
		);

	const iss = params.get('iss');

	if (
		(iss !== null ||
			issuer?.authorization_response_iss_parameter_supported) &&
		iss !== issuer?.issuer
	)
		throw new Error('OAuth issuer mismatch');

	return code;
}

export async function listen_for_sign_in(
	settings: McpOAuthSettings,
	stored: McpOAuthState | undefined,
) {
	const redirect = new URL(
		settings.callbackUrl ?? 'http://127.0.0.1/callback',
	);

	const host = redirect.hostname === '[::1]' ? '::1' : '127.0.0.1';
	const configured = Number(redirect.port) || settings.callbackPort;
	const registered = stored?.clientInformation?.redirect_uris?.[0];
	const preferred = Number(URL.parse(registered ?? '')?.port) || 0;

	let pending:
		| {
				state: string;
				issuer?: Issuer;
				result: PromiseWithResolvers<string>;
		  }
		| undefined;

	function matches(url: URL) {
		return (
			url.origin === redirect.origin &&
			url.pathname === redirect.pathname
		);
	}

	const server = createServer((request, response) => {
		const url = URL.parse(request.url ?? '/', redirect);
		response.setHeader('content-type', 'text/plain; charset=utf-8');

		if (!url) return response.writeHead(400).end('Bad request');

		if (!matches(url))
			return response.writeHead(404).end('Not found');

		if (!pending || url.searchParams.get('state') !== pending.state)
			return response
				.writeHead(400)
				.end('Invalid or expired OAuth state');

		try {
			pending.result.resolve(authorization_code(url, pending.issuer));
			response.end(
				'Authorization complete. You may close this window.',
			);
		} catch (error) {
			pending.result.reject(error);
			response
				.writeHead(url.searchParams.has('error') ? 200 : 400)
				.end('Authorization failed. You may close this window.');
		}
	});

	async function bind(port: number) {
		server.listen(port, host);
		await once(server, 'listening');
	}

	try {
		await bind(configured ?? preferred);
	} catch (error) {
		// A registered port can be busy; a configured port is mandatory.
		if (configured !== undefined || !preferred) throw error;
		await bind(0);
	}

	const address = server.address();

	if (!(address instanceof Object))
		throw new Error('No loopback port.');
	// A pre-registered redirect URI may be compared byte for byte.
	const fixed = redirect.port ? settings.callbackUrl : undefined;
	redirect.port = String(address.port);

	function pasted_code(
		input: string | undefined,
		state: string,
		issuer?: Issuer,
	) {
		const text = input?.trim();

		if (!text) throw new McpSignInCancelledError();
		const url = URL.parse(text);

		if (!url)
			throw new Error(
				'Expected the full redirect URL from the browser address bar',
			);

		if (!matches(url))
			throw new Error(
				"The redirect URL does not match this sign-in's redirect URI",
			);

		if (url.searchParams.get('state') !== state)
			throw new Error(
				'The redirect URL belongs to a different sign-in',
			);

		return authorization_code(url, issuer);
	}

	async function wait(
		state: string,
		ui: McpSignInUi,
		issuer?: Issuer,
	) {
		if (ui.signal?.aborted) throw new McpSignInCancelledError();
		const result = Promise.withResolvers<string>();
		pending = { state, issuer, result };
		const prompt = new AbortController();
		const cancel = () => result.reject(new McpSignInCancelledError());
		ui.signal?.addEventListener('abort', cancel, { once: true });

		const timer = setTimeout(
			() => result.reject(new Error('OAuth callback timed out')),
			5 * 60_000,
		);

		try {
			const pasted = ui
				.paste(prompt.signal)
				.then((input) => pasted_code(input, state, issuer));

			return await Promise.race([result.promise, pasted]);
		} finally {
			pending = undefined;
			clearTimeout(timer);
			ui.signal?.removeEventListener('abort', cancel);
			prompt.abort();
		}
	}

	async function close() {
		pending?.result.reject(new McpSignInCancelledError());
		const closed = once(server, 'close');
		server.close();
		server.closeAllConnections();
		await closed;
	}

	return { redirect_url: fixed ?? redirect.href, wait, close };
}
