<script lang="ts">
	import type {
		ObservabilityOverview,
		ObservabilityRangeName,
	} from '@svarness/core';
	import {
		compact,
		duration_text,
		money,
		observability_empty,
		observability_hash,
		percent_text,
		tokens_text,
	} from '@svarness/view';
	import StatTiles from '../primitives/stat-tiles.svelte';
	import ToolBars from '../tool-bars.svelte';
	import DayBars from './day-bars.svelte';
	import { report_days } from './report.ts';
	import SessionTable from './session-table.svelte';

	let {
		data,
		range,
	}: { data: ObservabilityOverview; range: ObservabilityRangeName } =
		$props();

	const t = $derived(data.totals);
	const input = $derived(t.input_tokens + t.cache_read_tokens);
	const days = $derived(report_days(data.days, range, Date.now()));

	const stats = $derived([
		{
			label: 'Cost',
			value: money(t.cost_usd),
			detail: `${t.sessions} ${t.sessions === 1 ? 'session' : 'sessions'}`,
		},
		{
			label: 'Turns',
			value: compact(t.turns),
			detail: `${t.requests} ${t.requests === 1 ? 'request' : 'requests'}`,
		},
		{
			label: 'Tool calls',
			value: compact(t.tool_calls),
			detail: `${t.tool_errors} failed · ${percent_text(t.error_rate)}`,
			danger: t.tool_errors > 0,
		},
		{
			label: 'Tokens',
			value: compact(t.input_tokens + t.output_tokens),
			detail: tokens_text(t.input_tokens, t.output_tokens),
		},
		{
			label: 'Cache reads',
			value: compact(t.cache_read_tokens),
			detail: input
				? `${percent_text(t.cache_read_tokens / input)} of input`
				: 'No input',
		},
		{
			label: 'Model p50',
			value: data.latency ? duration_text(data.latency.p50_ms) : '–',
			detail: data.latency
				? `p95 ${duration_text(data.latency.p95_ms)}`
				: 'No timed requests',
		},
	]);

	const bars = $derived(
		data.slowest_tools.map((tool) => ({
			name: tool.name,
			calls: tool.calls,
			errors: tool.errors,
			avg_ms: tool.total_ms / tool.calls,
		})),
	);
</script>

{#if !t.sessions}
	<p class="muted">{observability_empty}</p>
{:else}
	<StatTiles label="Totals" {stats} />
	<div class="report-grid">
		<section class="card">
			<h2>Cost per day</h2>
			<DayBars {days} field="cost_usd" label="Cost per day" />
		</section>
		<section class="card">
			<h2>Turns per day</h2>
			<DayBars {days} field="turns" label="Turns per day" />
		</section>
	</div>
	<div class="report-grid recent">
		<section class="card">
			<header>
				<h2>Top tools by time</h2>
				<a href={observability_hash({ view: 'tools', range })}
					>All tools →</a
				>
			</header>
			<ToolBars tools={bars} />
		</section>
		<section class="card">
			<header>
				<h2>Recent sessions</h2>
				<a href={observability_hash({ view: 'sessions', range })}
					>All sessions →</a
				>
			</header>
			<SessionTable sessions={data.recent_sessions} {range} recent />
		</section>
	</div>
{/if}
