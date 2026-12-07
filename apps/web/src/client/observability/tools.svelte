<script lang="ts">
	import type { ObservabilityTools } from '@svarness/core';
	import {
		ago,
		duration_text,
		failures_title,
		no_failures_text,
		observability_empty,
		trace_hash,
	} from '@svarness/view';

	let { data }: { data: ObservabilityTools } = $props();

	const now = Date.now();
</script>

{#if !data.tools.length}
	<p class="muted">{observability_empty}</p>
{:else}
	<section class="card">
		<div class="table-scroll">
			<table class="data-table">
				<thead>
					<tr>
						<th>Tool</th>
						<th class="num">Calls</th>
						<th class="num">Errors</th>
						<th class="num">p50</th>
						<th class="num">p95</th>
						<th class="num">Max</th>
						<th class="num">Total time</th>
					</tr>
				</thead>
				<tbody>
					{#each data.tools as tool (tool.name)}
						<tr>
							<td>{tool.name}</td>
							<td class="num">{tool.calls}</td>
							<td class="num" class:danger={tool.errors > 0}
								>{tool.errors}</td
							>
							<td class="num">{duration_text(tool.p50_ms)}</td>
							<td class="num">{duration_text(tool.p95_ms)}</td>
							<td class="num">{duration_text(tool.max_ms)}</td>
							<td class="num">{duration_text(tool.total_ms)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
	<section class="card">
		<h2>{failures_title}</h2>
		{#if data.failures.length}
			<ul class="failures">
				{#each data.failures as f (f.turn_id + f.call_id)}
					<li>
						<div>
							<a
								class="danger"
								href={trace_hash({
									session: f.session_id,
									span: f.span_id,
								})}><strong>{f.tool_name}</strong></a
							>
							<span class="muted"
								>{ago(f.ts, now)} · session {f.session_id.slice(0, 8)} ·
								turn {f.turn_id.slice(0, 8)} · call {f.call_id}</span
							>
						</div>
						<pre>{f.error_text}</pre>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">{no_failures_text}</p>
		{/if}
	</section>
{/if}
