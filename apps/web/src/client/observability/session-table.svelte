<script lang="ts">
	import type { ObservabilitySession } from '@svarness/core';
	import {
		ago,
		compact,
		money,
		no_sessions_text,
		trace_hash,
	} from '@svarness/view';

	let { sessions }: { sessions: readonly ObservabilitySession[] } =
		$props();

	const now = Date.now();
</script>

{#if sessions.length}
	<div class="table-scroll">
		<table class="data-table">
			<thead>
				<tr>
					<th>Session</th>
					<th>Workspace</th>
					<th class="num">Turns</th>
					<th class="num">Tool errors</th>
					<th class="num">Tokens</th>
					<th class="num">Cost</th>
					<th>Last active</th>
				</tr>
			</thead>
			<tbody>
				{#each sessions as s (s.workspace + s.session_id)}
					<tr>
						<td title={s.session_id}
							><a href={trace_hash({ session: s.session_id })}
								>{s.session_id.slice(0, 8)}</a
							></td
						>
						<td class="path" title={s.workspace}>{s.workspace}</td>
						<td class="num">{s.turns}</td>
						<td class="num" class:danger={s.tool_errors > 0}
							>{s.tool_errors}</td
						>
						<td class="num"
							>{compact(s.input_tokens + s.output_tokens)}</td
						>
						<td class="num">{s.cost_usd ? money(s.cost_usd) : '–'}</td
						>
						<td>{ago(s.last_at, now)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else}
	<p class="muted">{no_sessions_text}</p>
{/if}
