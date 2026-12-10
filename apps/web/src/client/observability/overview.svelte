<script lang="ts">
	import type { ObservabilityOverview } from '@svarness/core';
	import {
		compact,
		duration_text,
		money,
		observability_empty,
		percent_text,
	} from '@svarness/view';
	import DayBars from './day-bars.svelte';
	import SessionTable from './session-table.svelte';
	import ToolBars from '../transcript/tool-bars.svelte';

	let { data }: { data: ObservabilityOverview } = $props();

	const t = $derived(data.totals);

	const bars = $derived(
		data.slowest_tools.map((tool) => ({
			name: tool.name,
			calls: tool.calls,
			errors: tool.errors,
			avg_ms: tool.total_ms / tool.calls,
		})),
	);
</script>

{#if !t.requests && !t.tool_calls}
	<p class="muted">{observability_empty}</p>
{:else}
	<section class="card">
		<dl class="totals">
			<div>
				<dt>Cost</dt>
				<dd>{t.cost_usd ? money(t.cost_usd) : '–'}</dd>
			</div>
			<div>
				<dt>Turns</dt>
				<dd>{t.turns}</dd>
			</div>
			<div>
				<dt>Tool calls</dt>
				<dd>{t.tool_calls}</dd>
			</div>
			<div>
				<dt>Tool error rate</dt>
				<dd class:danger={t.tool_errors > 0}>
					{percent_text(t.error_rate)}
					<span class="muted">({t.tool_errors})</span>
				</dd>
			</div>
			<div>
				<dt>Tokens in</dt>
				<dd>{compact(t.input_tokens)}</dd>
			</div>
			<div>
				<dt>Tokens out</dt>
				<dd>{compact(t.output_tokens)}</dd>
			</div>
			<div>
				<dt>Model p50</dt>
				<dd>
					{data.latency ? duration_text(data.latency.p50_ms) : '–'}
				</dd>
			</div>
			<div>
				<dt>Model p95</dt>
				<dd>
					{data.latency ? duration_text(data.latency.p95_ms) : '–'}
				</dd>
			</div>
		</dl>
	</section>
	<section class="card">
		<h2>Cost per day</h2>
		<DayBars days={data.days} field="cost_usd" label="Cost per day" />
		<h2>Turns per day</h2>
		<DayBars days={data.days} field="turns" label="Turns per day" />
	</section>
	<section class="card">
		<h2>Top tools by time</h2>
		<ToolBars tools={bars} />
	</section>
	<section class="card">
		<h2>Recent sessions</h2>
		<SessionTable sessions={data.recent_sessions} />
	</section>
{/if}
