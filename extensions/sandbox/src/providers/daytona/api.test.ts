import { once } from 'node:events';
import { createServer } from 'node:http';
import * as v from 'valibot';
import { expect, test } from 'vite-plus/test';
import { daytona_api, type DaytonaFetch } from './api.ts';
import { daytona_exec } from './exec.ts';

const reply: DaytonaFetch = async () =>
	new Response(JSON.stringify({ ok: true }));

const schema = v.object({ ok: v.boolean() });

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
