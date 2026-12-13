import type {
	AgentUsage,
	Compaction,
	ContextMeter,
	SideUsage,
	Telemetry,
	UsageScope,
	UsageTotals,
} from '@svarness/core';

import {
	this_session_text,
	this_workspace_text,
} from './wording/index.ts';

// 3s ago, 2m ago, 1h ago.
export function ago(from: number, at: number) {
	const seconds = Math.max(0, Math.floor((at - from) / 1000));

	if (seconds < 60) return `${seconds}s ago`;
	const minutes = Math.floor(seconds / 60);

	if (minutes < 60) return `${minutes}m ago`;

	return `${Math.floor(minutes / 60)}h ago`;
}

// 9s, 2m, 1h: the age without "ago", for a header that must stay on one line.
export const ago_short = (from: number, at: number) =>
	ago(from, at).replace(' ago', '');

// 85, 1.2k, 42k, 4.0M, 112M, 1.5B. A value that rounds up to 1000 of a
// step reads as 1 of the next (999_999 is 1.0M, not 1000k).
export function compact(n: number) {
	if (n < 1000) return String(n);

	const steps = [
		[1000, 'k'],
		[1_000_000, 'M'],
		[1_000_000_000, 'B'],
	] as const;

	let index = steps.findLastIndex(([size]) => n >= size);

	if (
		Math.round(n / steps[index]![0]) >= 1000 &&
		index < steps.length - 1
	)
		index++;

	const [size, suffix] = steps[index]!;
	const tenths = Math.round((n * 10) / size);

	return tenths < 100
		? `${(tenths / 10).toFixed(1)}${suffix}`
		: `${Math.round(n / size)}${suffix}`;
}

// 42k / 200k · 21%: the context meter.
export const meter_text = (m: ContextMeter) =>
	`${compact(m.used)} / ${compact(m.window)} · ${m.percent}%`;

// Compacted 12 turns · 84k → 9k tokens: the header of a compaction card.
export const compaction_label = (c: Compaction) =>
	`Compacted ${c.turns} ${c.turns === 1 ? 'turn' : 'turns'} · ${compact(c.tokens_before)} → ${compact(c.tokens_after)} tokens`;

export const money = (usd: number) =>
	`$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;

// Live timers count completed seconds. Finished spans keep tenths under a minute.
export function format_elapsed(ms: number) {
	const total = Math.floor(ms / 1000);
	const minutes = Math.floor(total / 60);

	if (minutes < 1) return `${total}s`;

	const hours = Math.floor(minutes / 60);
	const rest = `${minutes % 60}m ${total % 60}s`;

	return hours ? `${hours}h ${rest}` : rest;
}

export function seconds(ms: number) {
	const tenths = Math.round(ms / 100);

	if (tenths >= 600) return format_elapsed(tenths * 100);

	return `${(tenths / 10).toFixed(1)}s`;
}

export function bar_widths(values: readonly number[]) {
	const high = Math.max(0, ...values);

	return values.map((v) => (high > 0 ? Math.max(0, v) / high : 0));
}

// Points of a sparkline in a `width` x `height` box.
export function sparkline_points(
	values: readonly number[],
	width: number,
	height: number,
) {
	if (!values.length) return '';
	const low = Math.min(...values);
	const high = Math.max(...values);

	return values
		.map((v, i) => {
			const x =
				values.length === 1
					? width / 2
					: (i / (values.length - 1)) * width;

			const y =
				high === low
					? height / 2
					: height - ((v - low) / (high - low)) * height;

			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}

// "This session" / "This workspace" for a usage scope.
export const scope_label = (scope: UsageScope) =>
	scope === 'session' ? this_session_text : this_workspace_text;

// The totals a usage line shows.
export type ShownTotals = Pick<
	UsageTotals,
	| 'turns'
	| 'requests'
	| 'tools'
	| 'input_tokens'
	| 'output_tokens'
	| 'cost_usd'
	| 'duration_ms'
> &
	Partial<Pick<UsageTotals, 'tool_errors'>>;

const requests_text = (count: number) =>
	`${count} ${count === 1 ? 'request' : 'requests'}`;

// "12 turns · 3 requests · 8 tool calls · 1.2k in / 85 out · $0.01 · 4.2s",
// without the scope label.
export function usage_totals_text(t: ShownTotals) {
	return (
		`${t.turns} ${t.turns === 1 ? 'turn' : 'turns'} · ` +
		`${requests_text(t.requests)} · ` +
		`${t.tools} tool ${t.tools === 1 ? 'call' : 'calls'}` +
		(t.tool_errors ? ` (${t.tool_errors} failed)` : '') +
		` · ${tokens_text(t.input_tokens, t.output_tokens)}` +
		(t.cost_usd ? ' · ' + money(t.cost_usd) : '') +
		` · ${seconds(t.duration_ms)}`
	);
}

// "suggestion x3 $0.0012, naming x1": side requests by kind, whose tokens
// and cost are already in the totals.
export const side_usage_text = (side: readonly SideUsage[]) =>
	side
		.map(
			(s) =>
				`${s.kind} x${s.requests}` +
				(s.cost_usd ? ` ${money(s.cost_usd)}` : ''),
		)
		.join(', ');

// "reviewer · 4 requests · 1.2k in / 85 out · $0.0012 · sandbox 1m 2s": one agent of the
// session, whose usage is already in the totals.
export const agent_usage_text = (agent: AgentUsage) =>
	`${agent.name} · ${requests_text(agent.requests)} · ${tokens_text(agent.input_tokens, agent.output_tokens)}` +
	(agent.cost_usd ? ` · ${money(agent.cost_usd)}` : '') +
	(agent.sandbox_ms !== undefined
		? ` · sandbox ${seconds(agent.sandbox_ms)}`
		: '');

// "1.2k in / 85 out".
export const tokens_text = (input: number, output: number) =>
	`${compact(input)} in / ${compact(output)} out`;

// How long a reply took: first request or tool start to last end. The same
// span telemetry sums for /usage (the turns view in schema.sql).
export function reply_ms({ requests, tools }: Telemetry) {
	const spans = [...requests, ...tools];

	return spans.length
		? Math.max(...spans.map((s) => s.ended_at)) -
				Math.min(...spans.map((s) => s.started_at))
		: 0;
}

// One muted line per finished reply: model, requests, tokens, cost, time.
export function usage_line(telemetry: Telemetry) {
	const { requests } = telemetry;
	const model = requests.findLast((r) => r.model)?.model;
	const cost = requests.reduce((sum, r) => sum + r.cost_usd, 0);
	const elapsed = reply_ms(telemetry);

	const sum = (key: 'input_tokens' | 'output_tokens') =>
		requests.reduce((total, r) => total + r[key], 0);

	return [
		model,
		requests_text(requests.length),
		tokens_text(sum('input_tokens'), sum('output_tokens')),
		cost > 0 ? money(cost) : undefined,
		seconds(elapsed),
	]
		.filter(Boolean)
		.join(' · ');
}

// 0.052 -> 5.2%, 0.5 -> 50%: a share between 0 and 1.
export const percent_text = (share: number) =>
	`${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`;

// 120ms, 1.5s: how long a tool call or request took.
export const duration_text = (ms: number) =>
	ms < 1000 ? `${Math.round(ms)}ms` : seconds(ms);
