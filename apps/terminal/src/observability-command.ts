import {
	is_observability_range,
	observability_range,
	observability_ranges,
	type ObservabilityRangeName,
	type ObservabilityTools,
} from '@svarness/core';
import {
	ago_short,
	compact,
	duration_text,
	failures_title,
	money,
	no_failures_text,
	observability_empty,
	observability_range_labels,
	observability_title,
	observability_unavailable,
	percent_text,
	tokens_text,
} from '@svarness/view';
import type { Choice } from './commands';
import type { AppServices } from './services';

// What the message reads from the app's services.
export type ObservabilityServices = Pick<
	AppServices,
	'observability' | 'web_url'
>;

export const fallback_range: ObservabilityRangeName = '7d';

const range_usage = `Usage: /observability [${observability_ranges.join('|')}]`;

// How many failures and trace links the message lists.
const failures_shown = 5;
const traces_shown = 3;
const name_width = 22;
const error_width = 40;

export function parse_range(args: string): ObservabilityRangeName {
	const name = args.trim() || fallback_range;

	if (!is_observability_range(name)) throw new Error(range_usage);

	return name;
}

// The hash of a browser-twin page, as apps/web builds it: the default
// range is left out.
export const observability_hash = (
	view: 'overview' | 'tools',
	range: ObservabilityRangeName,
) =>
	`#/observability/${view}${range === fallback_range ? '' : `?range=${range}`}`;

export const trace_hash = (session_id: string) =>
	`#/session/${session_id}`;

// Ranges after `/observability `, for Tab. Undefined when there is nothing
// to complete.
export function range_completion(draft: string) {
	const match = /^\/observability\s+(\S*)$/.exec(draft);

	if (!match) return undefined;
	const query = match[1];

	const options: Choice[] = observability_ranges
		.filter((name) => name.startsWith(query) && name !== query)
		.map((name) => ({
			id: name,
			label: name,
			description: observability_range_labels[name],
		}));

	return options.length
		? { query, options, title: '/observability' }
		: undefined;
}

// One line of an error's text, cut to fit a narrow terminal.
function first_line(text: string) {
	const line = text.split('\n')[0].trim();

	return line.length > error_width
		? `${line.slice(0, error_width - 1)}…`
		: line;
}

function tools_table(tools: ObservabilityTools['tools']) {
	const head = ['Tool', 'Calls', 'Err', 'p50', 'p95', 'max'];

	const rows = tools.map((t) => [
		t.name.length > name_width
			? `${t.name.slice(0, name_width - 1)}…`
			: t.name,
		String(t.calls),
		String(t.errors),
		duration_text(t.p50_ms),
		duration_text(t.p95_ms),
		duration_text(t.max_ms),
	]);

	const widths = head.map((h, i) =>
		Math.max(h.length, ...rows.map((r) => r[i].length)),
	);

	const line = (cells: string[]) =>
		'  ' +
		cells
			.map((c, i) =>
				i ? c.padStart(widths[i]) : c.padEnd(widths[0]),
			)
			.join('  ');

	return [line(head), ...rows.map(line)];
}

// Where the browser twin shows the same pages. `base` is the twin's URL
// while it is running.
function twin_lines(
	base: string | undefined,
	range: ObservabilityRangeName,
	session_ids: readonly string[],
) {
	if (!base)
		return [
			'Browser twin',
			'  Not running. /web starts it; the Observability page shows the same views.',
		];

	return [
		'Browser twin',
		`  Overview  ${base}${observability_hash('overview', range)}`,
		`  Tools     ${base}${observability_hash('tools', range)}`,
		...session_ids
			.slice(0, traces_shown)
			.map(
				(id) => `  Trace ${id.slice(0, 8)}  ${base}${trace_hash(id)}`,
			),
	];
}

// The /observability message: the overview and the tools for a range,
// then where the browser twin shows them.
export function observability_text(
	services: ObservabilityServices,
	args: string,
	now = Date.now(),
) {
	const range_name = parse_range(args);
	const reports = services.observability;

	if (!reports) return observability_unavailable;

	const range = observability_range(
		range_name,
		now,
		-new Date(now).getTimezoneOffset() * 60_000,
	);

	const { totals: t, latency } = reports.overview(range);
	const tools = reports.tools(range);
	const header = `${observability_title} · ${observability_range_labels[range_name]}`;
	const base = services.web_url?.();

	if (!t.turns && !t.requests && !t.tool_calls)
		return [
			header,
			`  ${observability_empty}`,
			...twin_lines(base, range_name, []),
		].join('\n');

	const failures = tools.failures.slice(0, failures_shown);

	const trace_ids = [
		...new Set(tools.failures.map((f) => f.session_id)),
	];

	return [
		header,
		`  Turns ${t.turns} · Requests ${t.requests} · Tool calls ${t.tool_calls}` +
			` · Failed ${t.tool_errors} (${percent_text(t.error_rate)})` +
			(t.cost_usd ? ` · ${money(t.cost_usd)}` : ''),
		`  ${tokens_text(t.input_tokens, t.output_tokens)}` +
			(t.cache_read_tokens
				? ` · ${compact(t.cache_read_tokens)} cache read`
				: ''),
		latency
			? `  Model latency · p50 ${duration_text(latency.p50_ms)} · p95 ${duration_text(latency.p95_ms)}`
			: '',
		'Tools',
		...(tools.tools.length
			? tools_table(tools.tools)
			: ['  No tool calls.']),
		failures_title,
		...(failures.length
			? failures.map(
					(f) =>
						`  ${ago_short(f.ts, now)} ago · ${f.tool_name} · ${first_line(f.error_text) || 'no error text'} · ${f.session_id.slice(0, 8)}`,
				)
			: [`  ${no_failures_text}`]),
		...twin_lines(base, range_name, trace_ids),
	]
		.filter(Boolean)
		.join('\n');
}
