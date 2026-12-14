import type { Conversation } from '@svarness/core';
import {
	observability_ranges,
	type ObservabilityOverview,
	type ObservabilityRangeName,
	type ObservabilityTools,
} from '@svarness/domain';
import {
	is_observability_range,
	observability_range,
} from '@svarness/rules';
import type {
	NoticeContent,
	NoticePart,
} from '@svarness/presentation';
import {
	ago,
	compact,
	default_observability_range,
	duration_text,
	failures_title,
	money,
	no_failures_text,
	observability_empty,
	observability_hash,
	observability_range_labels,
	observability_title,
	observability_unavailable,
	percent_text,
	tokens_text,
	trace_hash,
	wrap_pieces,
} from '@svarness/presentation';
import type { AppServices } from '../services.ts';
import { clip_label } from '../status.ts';
import { string_width } from '../string-width.ts';
import type { Choice } from './commands.ts';

export type ObservabilityServices = Pick<
	AppServices,
	'observability' | 'dashboard_url'
>;

const report_options = [
	'tui',
	'trace',
	...observability_ranges,
] as const;

const range_usage = `Usage: /observability [${report_options.join('|')}]`;
const tools_shown = 5;
const failures_shown = 5;
const traces_shown = 3;
const name_width = 22;
const fallback_width = 96;

// Columns the app's padding and scrollbar take from the terminal width.
const notice_margin = 6;
const error_lines = 3;
const error_indent = '  ';

// The error on up to `error_lines` lines: the first after `head`, the rest
// indented, so the cause shows instead of being cut at the first line.
// Each line, the first with `head`, is at most `width` columns.
function wrap_error(
	head: string,
	error: string,
	width: number,
): string[] {
	const lines = wrap_pieces(
		[{ text: head + error, style: {} }],
		width - error_indent.length,
		string_width,
	);

	return lines.slice(0, error_lines).map(({ pieces }, i) => {
		const line =
			(i ? error_indent : '') + pieces.map((p) => p.text).join('');

		return i === error_lines - 1 && lines.length > error_lines
			? clip_label(line + '…', width)
			: line;
	});
}

// The width failure lines wrap to: the terminal's when it is known.
export const notice_width = (columns?: number) =>
	columns
		? Math.max(error_indent.length + 2, columns - notice_margin)
		: fallback_width;

export function parse_range(args: string): ObservabilityRangeName {
	const name = args.trim() || default_observability_range;

	if (!is_observability_range(name)) throw new Error(range_usage);

	return name;
}

// Ranges after `/observability `, for Tab. Undefined when there is nothing
// to complete.
export function range_completion(draft: string) {
	const match = /^\/observability\s+(\S*)$/.exec(draft);

	if (!match) return undefined;
	const query = match[1];

	const options: Choice[] = report_options.flatMap((name) => {
		if (!name.startsWith(query) || name === query) return [];

		const description =
			name === 'tui' || name === 'trace'
				? 'Follow this session in the terminal'
				: observability_range_labels[name];

		return [{ id: name, label: name, description }];
	});

	return options.length
		? { query, options, title: '/observability' }
		: undefined;
}

const report_row = (
	text: string,
	role?: NoticePart['role'],
): NoticePart[] => [{ text, role }];

// Drop the `mcp__` prefix and cut a long name in the middle, so both the
// server at the start and the action at the end still show.
export function table_name(name: string) {
	const label = name.replace(/^mcp__/, '');

	if (label.length <= name_width) return label;
	const tail = Math.floor((name_width - 1) / 2);
	const head = name_width - 1 - tail;

	return `${label.slice(0, head)}…${label.slice(label.length - tail)}`;
}

function tools_table(
	tools: ObservabilityTools['tools'],
	tools_url?: string,
) {
	if (!tools.length) return [report_row('No tool calls.')];

	const top = tools
		.toSorted(
			(a, b) =>
				Number(b.errors > 0) - Number(a.errors > 0) ||
				b.calls - a.calls ||
				b.errors - a.errors ||
				a.name.localeCompare(b.name),
		)
		.slice(0, tools_shown);

	const head = ['Tool', 'Calls', 'Err', 'p50', 'p95', 'max'];

	const rows = top.map((t) => [
		table_name(t.name),
		String(t.calls),
		String(t.errors),
		duration_text(t.p50_ms),
		duration_text(t.p95_ms),
		duration_text(t.max_ms),
	]);

	const widths = head.map((h, i) =>
		Math.max(h.length, ...rows.map((r) => r[i].length)),
	);

	const cells = (row: string[]) =>
		row
			.map((c, i) =>
				i ? c.padStart(widths[i]) : c.padEnd(widths[0]),
			)
			.join('  ');

	const table = [
		report_row(cells(head)),
		...rows.map((row, i) =>
			report_row(cells(row), top[i].errors ? 'failure' : undefined),
		),
	];

	const more = tools.length - top.length;

	if (more)
		table.push([
			{
				text: `+${more} more → Tools in dashboard`,
				href: tools_url,
			},
		]);

	return table;
}

function dashboard_links(
	base: string | undefined,
	range: ObservabilityRangeName,
	tools_url: string | undefined,
	failures: ObservabilityTools['failures'],
): NoticePart[] {
	if (!base)
		return report_row(
			'Live trace: /observability tui · Browser: /observability',
		);

	const ids = [...new Set(failures.map((f) => f.session_id))].slice(
		0,
		traces_shown,
	);

	return [
		{ text: 'Dashboard: ', role: 'heading' },
		{ text: 'Live trace', href: base + trace_hash({}) },
		{ text: ' · ' },
		{
			text: 'Overview',
			href: base + observability_hash({ view: 'overview', range }),
		},
		{ text: ' · ' },
		{ text: 'Tools', href: tools_url },
		...ids.flatMap((id) => [
			{ text: ' · ' },
			{
				text: `Trace ${id.slice(0, 8)}`,
				href: base + trace_hash({ session: id }),
			},
		]),
	];
}

function overview_lines({
	totals: t,
	latency,
}: ObservabilityOverview) {
	const failed = `Failed ${t.tool_errors} (${percent_text(t.error_rate)})`;

	const lines = [
		[
			...report_row(
				`Turns ${t.turns} · Requests ${t.requests} · Tool calls ${t.tool_calls} · `,
			),
			...report_row(failed, t.tool_errors ? 'failure' : undefined),
		],
		report_row(
			tokens_text(t.input_tokens, t.output_tokens) +
				(t.cache_read_tokens
					? ` · ${compact(t.cache_read_tokens)} cache read`
					: ''),
		),
	];

	if (t.cost_usd) lines[0].push({ text: ` · ${money(t.cost_usd)}` });

	if (latency)
		lines.push(
			report_row(
				`Model latency · p50 ${duration_text(latency.p50_ms)} · p95 ${duration_text(latency.p95_ms)}`,
			),
		);

	return lines;
}

export async function observability_command(
	services: AppServices | undefined,
	args: string,
	phase: Conversation['phase'],
) {
	if (!services) throw new Error('Observability unavailable.');

	if (args === 'trace' || args === 'tui')
		return { kind: 'trace' } as const;

	if (!args) {
		if (!services.dashboard)
			throw new Error('The observability dashboard is unavailable.');
		const base = await services.dashboard();
		const url = phase === 'idle' ? base : base + trace_hash({});
		const opened = await services.open_url(url).catch(() => false);

		const label = opened
			? 'Opened observability'
			: 'Open observability in your browser';

		return {
			kind: 'message',
			text: `${label} · ${url}\nPrivate link · closes when you exit. Terminal trace: /observability tui`,
		} as const;
	}

	return {
		kind: 'message',
		text: observability_notice(services, args),
	} as const;
}

export function observability_notice(
	services: ObservabilityServices,
	args: string,
	now = Date.now(),
	columns: number | undefined = process.stdout.columns,
): NoticeContent {
	const range_name = parse_range(args);
	const reports = services.observability;

	if (!reports) return observability_unavailable;

	const range = observability_range(
		range_name,
		now,
		-new Date(now).getTimezoneOffset() * 60_000,
	);

	const overview = reports.overview(range);
	const { totals: t } = overview;
	const base = services.dashboard_url?.();

	const tools_url =
		base &&
		base + observability_hash({ view: 'tools', range: range_name });

	const header = report_row(
		`${observability_title} · ${observability_range_labels[range_name]}`,
		'heading',
	);

	if (!t.turns && !t.requests && !t.tool_calls)
		return [
			header,
			report_row(observability_empty),
			dashboard_links(base, range_name, tools_url, []),
		];
	const { tools, failures } = reports.tools(range);

	return [
		header,
		...overview_lines(overview),
		dashboard_links(base, range_name, tools_url, failures),
		report_row('Tools, failing first', 'heading'),
		...tools_table(tools, tools_url),
		report_row(failures_title, 'heading'),
		...(failures.length
			? failures.slice(0, failures_shown).flatMap((f) => {
					const error = f.error_text.trim() || 'no error text';

					const head = `${ago(f.ts, now)} · ${table_name(f.tool_name)} · `;

					return wrap_error(head, error, notice_width(columns)).map(
						(line) => report_row(line, 'failure'),
					);
				})
			: [report_row(no_failures_text)]),
	];
}
