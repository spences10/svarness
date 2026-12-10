import { expect, test } from 'vite-plus/test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import * as v from 'valibot';
import { daytona_api, type DaytonaFetch } from './api.ts';
import { daytona_exec } from './exec.ts';

const reply: DaytonaFetch = async () =>
	new Response(JSON.stringify({ ok: true }));

const schema = v.object({ ok: v.boolean() });

// Built-in fetch gives up on a reply with no headers after 5 minutes
// (headersTimeout, measured on Node 26.15 in the pull request for this
// test), too long to wait in a test. So the test checks which sender
// carries which call, and that the node:https sender completes a reply
// that arrives late.
test('only a call that waits for a command goes to the sender with no timeout', async () => {
	const sent: string[] = [];

	const api = daytona_api({
		api_key: 'key',
		fetch: async (url) => {
			sent.push(`fetch ${url.pathname}`);

			return reply(url, {});
		},
		patient_fetch: async (url) => {
			sent.push(`patient ${url.pathname}`);

			return reply(url, {});
		},
	});

	await api.request('GET', '/sandbox', schema);

	await api.request('POST', '/process/execute', schema, {
		base: 'https://toolbox.example/proxy',
		no_idle_timeout: true,
	});

	expect(sent).toEqual([
		'fetch /api/sandbox',
		'patient /proxy/process/execute',
	]);
});

test('a command whose reply comes late still completes over the default sender', async () => {
	const server = createServer((_req, res) => {
		setTimeout(() => res.end(JSON.stringify({ ok: true })), 300);
	}).listen(0, '127.0.0.1');

	await once(server, 'listening');
	const address = server.address();

	if (!(address instanceof Object)) throw new Error('No port.');
	const { port } = address;

	try {
		const api = daytona_api({ api_key: 'key' });

		const result = await api.request(
			'POST',
			'/process/execute',
			schema,
			{
				base: `http://127.0.0.1:${port}`,
				no_idle_timeout: true,
				body: { command: 'sleep 1' },
			},
		);

		expect(result).toEqual({ ok: true });
	} finally {
		server.close();
	}
});

// exec.ts must ask for the sender with no timeout, or a command that
// runs longer than Node's 5 minutes is cut off.
test('running a command goes through the sender with no timeout', async () => {
	const sent: string[] = [];

	const api = daytona_api({
		api_key: 'key',
		fetch: async (url) => {
			sent.push(`fetch ${url.pathname}`);

			return reply(url, {});
		},
		patient_fetch: async (url) => {
			sent.push(`patient ${url.pathname}`);

			return new Response(
				JSON.stringify({ exitCode: 0, result: '' }),
			);
		},
	});

	await daytona_exec(
		{ api, base: 'https://toolbox.example/proxy' },
		undefined,
		'sleep 600',
	);

	expect(sent).toEqual(['patient /proxy/process/execute']);
});
