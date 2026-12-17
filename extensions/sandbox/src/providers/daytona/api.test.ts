import * as v from 'valibot';
import { expect, test, vi } from 'vite-plus/test';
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

test('a command without a sender never falls back to global fetch', async () => {
	using send = vi
		.spyOn(globalThis, 'fetch')
		.mockResolvedValue(Response.json({}));

	const api = daytona_api({ api_key: 'key' });

	await expect(
		daytona_exec(
			{ api, base: 'https://toolbox.example/proxy' },
			undefined,
			'pwd',
		),
	).rejects.toThrow('fetch_no_idle_timeout');
	expect(send).not.toHaveBeenCalled();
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
