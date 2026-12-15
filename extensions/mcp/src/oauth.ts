// OAuth for remote MCP servers, with pi-mcp's client: connections send the
// stored token and refresh it; sign-in opens the browser and waits for the
// redirect on loopback, or for the address the user pastes when the
// browser runs on another machine (SSH).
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

// The name authorization servers show for a registered client.
const client_name = 'svarness';

export type McpOAuthTarget = {
	// The server's name; with the URL, the key of its stored sign-in.
	name: string;
	url: string;
	settings: McpOAuthSettings;
};

// What a sign-in asks of the screen.
export type McpSignInUi = {
	// The page to sign in on. Open it in the browser and show it.
	open: (url: string) => void;
	// The address the browser ended on, when the loopback redirect cannot
	// reach this machine. Empty or undefined cancels.
	paste: (signal: AbortSignal) => Promise<string | undefined>;
	signal?: AbortSignal;
};

// The auth provider of one connection. `challenge` keeps the server's last
// WWW-Authenticate challenge, for the next sign-in.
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

// Signs in to one server and stores the tokens. Uses the stored refresh
// token instead when it still works.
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
