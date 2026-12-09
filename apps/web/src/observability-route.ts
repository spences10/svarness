import {
	is_observability_range,
	observability_range,
	observability_ranges,
	type ObservabilityRange,
	type ObservabilityReports,
	type SessionsFilter,
} from '@svarness/core';
import type { Routed } from './routes.ts';

const prefix = '/api/observability/';

const default_range = '7d';

const plain = 'text/plain; charset=utf-8';

const fail = (message: string, status: number): Routed => ({
	status,
	type: plain,
	body: message + '\n',
});

const views = ['overview', 'sessions', 'tools'];

export const is_observability_path = (pathname: string) =>
	views.some((view) => pathname === prefix + view);

function report_of(
	reports: ObservabilityReports,
	view: string,
	range: ObservabilityRange,
	filter: SessionsFilter,
) {
	switch (view) {
		case 'overview':
			return reports.overview(range);
		case 'sessions':
			return reports.sessions(range, filter);
		case 'tools':
			return reports.tools(range);
		default:
			return undefined;
	}
}

// GET /api/observability/overview|sessions|tools?range=24h|7d|30d|all
// Sessions also takes `q` (search) and `workspace`. Read-only; the server
// checks access before it gets here.
export function observability_route(
	reports: ObservabilityReports | undefined,
	url: URL,
	now = Date.now(),
): Routed {
	if (!reports)
		return fail('The observability log is not available.', 503);
	const get = (name: string) => url.searchParams.get(name);
	const view = url.pathname.slice(prefix.length);
	const chosen = get('range') ?? default_range;

	if (!is_observability_range(chosen))
		return fail(
			`range must be ${observability_ranges.join(', ')}.`,
			400,
		);

	// Days are cut where the terminal's clock is.
	const range = observability_range(
		chosen,
		now,
		-new Date(now).getTimezoneOffset() * 60_000,
	);

	try {
		const body = report_of(reports, view, range, {
			search: get('q') ?? undefined,
			workspace: get('workspace') ?? undefined,
		});

		if (body === undefined) return fail('Not found.', 404);

		return {
			status: 200,
			type: 'application/json',
			body: JSON.stringify(body),
		};
	} catch {
		return fail('The observability log could not be read.', 503);
	}
}
