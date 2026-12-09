import {
	Conversation,
	type ObservabilityRange,
	type ObservabilityReports,
	type SessionsFilter,
} from '@svarness/core';
import { afterEach, expect, test } from 'vite-plus/test';
import { observability_route } from './observability-route.ts';
import { start_web } from './server.svelte.ts';
import { TestSettings } from './test-settings.svelte.ts';

const empty_totals = {
	cost_usd: 0,
	sessions: 0,
	turns: 0,
	requests: 0,
	tool_calls: 0,
	tool_errors: 0,
	error_rate: 0,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
};

// Records what the route asked for.
function reports() {
	const asked: {
		view: string;
		range: ObservabilityRange;
		filter?: SessionsFilter;
	}[] = [];

	const given: ObservabilityReports = {
		overview(range) {
			asked.push({ view: 'overview', range });

			return {
				totals: empty_totals,
				days: [],
				slowest_tools: [],
				recent_sessions: [],
			};
		},
		sessions(range, filter) {
			asked.push({ view: 'sessions', range, filter });

			return { sessions: [], workspaces: ['/w'] };
		},
		tools(range) {
			asked.push({ view: 'tools', range });

			return { tools: [], failures: [] };
		},
	};

	return { given, asked };
}

const now = Date.UTC(2026, 0, 10, 12);
const url = (path: string) => new URL('http://localhost' + path);

test('the route reads the range from the URL, defaulting to 7 days', () => {
	const { given, asked } = reports();

	observability_route(given, url('/api/observability/overview'), now);
	observability_route(
		given,
		url('/api/observability/overview?range=24h'),
		now,
	);

	observability_route(
		given,
		url('/api/observability/tools?range=all'),
		now,
	);

	expect(asked.map((a) => [a.view, now - a.range.from])).toEqual([
		['overview', 7 * 86_400_000],
		['overview', 86_400_000],
		['tools', now],
	]);
	expect(asked[0].range.to).toBe(now + 1);
});

test('sessions takes a search and a workspace filter', () => {
	const { given, asked } = reports();

	const routed = observability_route(
		given,
		url('/api/observability/sessions?q=abc&workspace=%2Fw'),
		now,
	);

	expect(routed.status).toBe(200);
	expect(asked[0].filter).toEqual({ search: 'abc', workspace: '/w' });
	expect(JSON.parse(routed.body)).toEqual({
		sessions: [],
		workspaces: ['/w'],
	});
});

test('a bad range is 400 and a missing log is 503', () => {
	const { given } = reports();

	expect(
		observability_route(
			given,
			url('/api/observability/overview?range=1y'),
			now,
		).status,
	).toBe(400);

	expect(
		observability_route(
			undefined,
			url('/api/observability/overview'),
			now,
		).status,
	).toBe(503);

	const broken: ObservabilityReports = {
		...given,
		overview() {
			throw new Error('no such table');
		},
	};

	expect(
		observability_route(
			broken,
			url('/api/observability/overview'),
			now,
		).status,
	).toBe(503);
});

const running: { stop(): void }[] = [];

afterEach(() => {
	for (const server of running.splice(0)) server.stop();
});

async function serve(observability?: ObservabilityReports) {
	const conversation = new Conversation({
		model: { async reply() {} },
	});

	const web = await start_web({
		conversation,
		services: {
			usage: () => {
				throw new Error('unused');
			},
			read_file: async () => '',
			observability,
		},
		settings: new TestSettings(),
		themes: [],
	});

	running.push(web, { stop: () => conversation.dispose() });
	const base = new URL(web.url);

	return {
		origin: base.origin,
		get: (
			path: string,
			cookie = `svarness_web=${base.searchParams.get('token')}`,
		) => fetch(base.origin + path, { headers: { cookie } }),
	};
}

test('the server needs the token for every observability path', async () => {
	const s = await serve(reports().given);

	for (const view of ['overview', 'sessions', 'tools']) {
		const path = `/api/observability/${view}`;

		expect((await fetch(s.origin + path)).status).toBe(401);
		expect((await s.get(path, 'svarness_web=wrong')).status).toBe(
			401,
		);

		const ok = await s.get(path);

		expect(ok.status).toBe(200);
		expect(ok.headers.get('content-type')).toContain(
			'application/json',
		);
	}

	const overview = await (
		await s.get('/api/observability/overview')
	).json();

	expect(overview).toEqual({
		totals: empty_totals,
		days: [],
		slowest_tools: [],
		recent_sessions: [],
	});
});

test('without a log the server says so', async () => {
	const s = await serve();

	expect((await s.get('/api/observability/tools')).status).toBe(503);
	expect((await s.get('/api/observability/other')).status).toBe(404);
});
