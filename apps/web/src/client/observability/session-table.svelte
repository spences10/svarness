<script lang="ts">
	import type {
		ObservabilityRangeName,
		ObservabilitySession,
	} from '@svarness/domain';
	import {
		ago,
		compact,
		duration_text,
		money,
		no_sessions_text,
		observability_hash,
		trace_hash,
	} from '@svarness/presentation';
	import Tooltips from '../primitives/tooltips.svelte';
	import { project_label } from './report.ts';

	let {
		sessions,
		range,
		recent = false,
	}: {
		sessions: readonly ObservabilitySession[];
		range: ObservabilityRangeName;
		recent?: boolean;
	} = $props();

	const orders = {
		last_at: 'Most recent',
		turns: 'Most turns',
		tool_errors: 'Most direct tool errors',
		cost_usd: 'Highest cost',
	};

	let order = $state<keyof typeof orders>('last_at');

	const sorted = $derived(
		sessions.toSorted((a, b) => b[order] - a[order]),
	);

	const cost = $derived(
		sessions.reduce((sum, s) => sum + s.cost_usd, 0),
	);

	const headings = $derived([
		'Session',
		'Turns',
		'Errors / calls',
		'Tokens',
		'Cost',
		...(recent ? [] : ['Elapsed']),
		'Last active',
	]);
</script>

{#if !recent}
	<header>
		<h2>Sessions</h2>
		<span class="muted">{sessions.length} shown</span>
		<span class="muted">{money(cost)}</span>
		<select aria-label="Sort sessions" bind:value={order}>
			{#each Object.entries(orders) as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</header>
{/if}
{#if sessions.length}
	<Tooltips>
		{#snippet children(Trigger)}
			<div class="table-scroll">
				<table
					class="data-table session-report"
					aria-label={recent ? 'Recent sessions' : 'Sessions'}
				>
					<thead>
						<tr>
							{#each headings as heading, i (heading)}
								<th class={{ num: i > 0 }}>{heading}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each sorted as s (`${s.workspace}:${s.session_id}`)}
							<tr>
								<td>
									<Trigger payload={s.session_id}>
										{#snippet child({ props })}
											<a
												{...props}
												href={trace_hash({ session: s.session_id })}
											>
												{s.title ?? s.session_id.slice(0, 8)}
											</a>
										{/snippet}
									</Trigger>
									<Trigger payload={s.workspace}>
										{#snippet child({ props })}
											<a
												{...props}
												class="project"
												href={observability_hash({
													view: 'sessions',
													range,
													workspace: s.workspace,
												})}
											>
												{project_label(s.workspace)}{s.model
													? ' · ' + s.model
													: ''}
											</a>
										{/snippet}
									</Trigger>
								</td>
								<td class="num">{s.turns}</td>
								<td class="num">
									<span class={{ danger: s.tool_errors > 0 }}>
										{s.tool_errors} / {s.tool_calls} direct
									</span>
									{#if s.nested_tool_calls}
										<br /><span
											class={{ danger: s.nested_tool_errors > 0 }}
										>
											{s.nested_tool_errors} / {s.nested_tool_calls} nested
										</span>
									{/if}
								</td>
								<td class="num">
									{compact(s.input_tokens + s.output_tokens)}
								</td>
								<td class="num">{money(s.cost_usd)}</td>
								{#if !recent}<td class="num">
										{duration_text(s.last_at - s.first_at)}
									</td>{/if}
								<Trigger
									payload={new Date(s.last_at).toLocaleString()}
								>
									{#snippet child({ props })}
										<td {...props} class="num">
											{ago(s.last_at, Date.now())}
										</td>
									{/snippet}
								</Trigger>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/snippet}
	</Tooltips>
{:else}
	<p class="muted">{no_sessions_text}</p>
{/if}
