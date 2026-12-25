import { rejects } from 'node:assert/strict';
import { expect, onTestFinished, test } from 'vite-plus/test';
import {
	listen_for_sign_in,
	McpSignInCancelledError,
} from './loopback.ts';

async function listen(
	...args: Parameters<typeof listen_for_sign_in>
) {
	const listener = await listen_for_sign_in(...args);
	onTestFinished(listener.close);

	return listener;
}

const open = () => {};

test('a stale browser tab cannot finish the current sign-in or close the paste prompt', async () => {
	const { redirect_url, wait } = await listen({}, undefined);
	let prompt: AbortSignal | undefined;

	const code = wait('current', {
		open,
		paste(signal) {
			prompt = signal;

			return new Promise<undefined>(() => {});
		},
	});

	const stale = await fetch(`${redirect_url}?state=old&code=wrong`);
	expect(stale.status).toBe(400);
	expect(prompt?.aborted).toBe(false);

	const valid = await fetch(
		`${redirect_url}?state=current&code=right`,
	);

	expect(valid.ok).toBe(true);
	expect(await code).toBe('right');
	expect(prompt?.aborted).toBe(true);
});

test('pasted redirects must match the callback, state and authorization server', async () => {
	const { redirect_url, wait } = await listen(
		{ callbackUrl: 'http://localhost/sign-in' },
		undefined,
	);

	const issuer = 'https://auth.example.org';

	const paste = (url: string) =>
		wait(
			'current',
			{ open, paste: async () => url },
			{
				issuer,
				authorization_response_iss_parameter_supported: true,
			},
		);

	const url = `${redirect_url}?state=current&code=foo%2Bbar`;
	await rejects(
		paste(url.replace('localhost', 'example.org')),
		/redirect URI/,
	);
	await rejects(
		paste(url.replace('/sign-in', '/other')),
		/redirect URI/,
	);
	await rejects(
		paste(url.replace('current', 'old')),
		/different sign-in/,
	);
	await rejects(paste(url), /issuer mismatch/);
	await rejects(
		paste(`${url}&iss=https://other.example.org`),
		/issuer mismatch/,
	);
	expect(await paste(` ${url}&iss=${issuer} `)).toBe('foo+bar');
});

test('dismissal and abort both cancel even if the prompt never answers', async () => {
	const { wait } = await listen({}, undefined);
	await rejects(
		wait('state', { open, paste: async () => undefined }),
		McpSignInCancelledError,
	);
	const abort = new AbortController();

	const waiting = wait('state', {
		open,
		signal: abort.signal,
		paste: () => new Promise<undefined>(() => {}),
	});

	abort.abort();
	await rejects(waiting, McpSignInCancelledError);
});

test('reuse a registered port when free, but only require a configured port', async () => {
	const first = await listen_for_sign_in({}, undefined);
	const registered = first.redirect_url;
	await first.close();

	const stored = {
		serverUrl: 'https://example.org/mcp',
		clientInformation: {
			client_id: 'id',
			redirect_uris: [registered],
		},
	};

	expect((await listen({}, stored)).redirect_url).toBe(registered);
	expect((await listen({}, stored)).redirect_url).not.toBe(
		registered,
	);
	await rejects(
		listen(
			{ callbackPort: Number(new URL(registered).port) },
			stored,
		),
		{ code: 'EADDRINUSE' },
	);
});
