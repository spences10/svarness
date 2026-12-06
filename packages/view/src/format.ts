import type { Telemetry } from '@svarness/core';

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

// 1234 -> 1.2k, 85 -> 85.
export const compact = (n: number) =>
	n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;

export const money = (usd: number) =>
	`$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// A link is only a link when it goes somewhere the page may open.
export function safe_href(href: unknown): string | undefined {
	if (typeof href !== 'string') return undefined;

	try {
		const url = new URL(href);

		return ['http:', 'https:', 'mailto:'].includes(url.protocol)
			? href
			: undefined;
	} catch {
		return undefined;
	}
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
export const scope_label = (scope: 'session' | 'workspace') =>
	scope === 'session' ? 'This session' : 'This workspace';

type UsageTotals = {
	turns: number;
	requests: number;
	tools: number;
	input_tokens: number;
	output_tokens: number;
	cost_usd: number;
	duration_ms: number;
};

// "12 turns · 3 requests · 8 tool calls · 1.2k in / 85 out · $0.01 · 4.2s",
// without the scope label.
export function usage_totals_text(t: UsageTotals) {
	return (
		`${t.turns} ${t.turns === 1 ? 'turn' : 'turns'} · ` +
		`${t.requests} ${t.requests === 1 ? 'request' : 'requests'} · ` +
		`${t.tools} tool calls · ` +
		`${compact(t.input_tokens)} in / ${compact(t.output_tokens)} out` +
		(t.cost_usd ? ' · ' + money(t.cost_usd) : '') +
		` · ${seconds(t.duration_ms)}`
	);
}

// "1.2k in / 85 out".
export const tokens_text = (input: number, output: number) =>
	`${compact(input)} in / ${compact(output)} out`;

// One muted line per finished reply: model, requests, tokens, cost, time.
export function usage_line({ requests, tools }: Telemetry) {
	const spans = [...requests, ...tools];
	const model = requests.findLast((r) => r.model)?.model;
	const cost = requests.reduce((sum, r) => sum + r.cost_usd, 0);

	const elapsed = spans.length
		? (Math.max(...spans.map((s) => s.ended_at)) -
				Math.min(...spans.map((s) => s.started_at))) /
			1000
		: 0;

	const sum = (key: 'input_tokens' | 'output_tokens') =>
		requests.reduce((total, r) => total + r[key], 0);

	return [
		model,
		`${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`,
		tokens_text(sum('input_tokens'), sum('output_tokens')),
		cost > 0 ? money(cost) : undefined,
		`${elapsed.toFixed(1)}s`,
	]
		.filter(Boolean)
		.join(' · ');
}
