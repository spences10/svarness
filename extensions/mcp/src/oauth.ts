import {
	completeMcpSignIn,
	createMcpAuthProvider,
	listenForLoopbackSignIn,
	startMcpSignIn,
	waitForLoopbackSignIn,
	type McpAuthProvider,
	type McpOAuthSettings,
	type OAuthChallenge,
} from '@earendil-works/pi-mcp/oauth';
import { mcp_oauth_store } from './oauth-store.ts';

const client_name = 'svarness';

export type McpOAuthTarget = {
	name: string;
	url: string;
	settings: McpOAuthSettings;
};

export type McpSignInUi = {
	open: (url: string) => void;
	paste: (signal: AbortSignal) => Promise<string | undefined>;
	signal?: AbortSignal;
};

export function mcp_auth_provider(
	path: string,
	target: McpOAuthTarget,
	on_challenge: (challenge: OAuthChallenge) => void,
): McpAuthProvider {
	return createMcpAuthProvider({
		serverUrl: target.url,
		store: mcp_oauth_store(path, target.name, target.url),
		settings: () => target.settings,
		clientName: client_name,
		onChallenge: on_challenge,
	});
}

export async function sign_in_mcp(
	path: string,
	target: McpOAuthTarget,
	ui: McpSignInUi,
	challenge?: OAuthChallenge,
) {
	const store = mcp_oauth_store(path, target.name, target.url);

	const loopback = await listenForLoopbackSignIn({
		serverUrl: target.url,
		store,
		settings: target.settings,
	});

	try {
		const options = {
			serverUrl: target.url,
			store,
			settings: target.settings,
			clientName: client_name,
			redirectUrl: loopback.redirectUrl,
			challenge,
			signal: ui.signal,
		};

		const started = await startMcpSignIn(options);

		if (started.kind === 'authorized') return;
		ui.open(started.authorizationUrl);

		const response = await waitForLoopbackSignIn({
			callback: loopback.callback,
			authorization: started,
			promptForRedirectUrl: ui.paste,
			signal: ui.signal,
		});

		await completeMcpSignIn({
			...options,
			authorization: started,
			response,
		});
	} finally {
		await loopback.callback.close();
	}
}
