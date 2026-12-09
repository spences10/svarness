<script lang="ts">
	import { observability_ranges } from '@svarness/core';
	import {
		observability_range_labels,
		observability_title,
		observability_unavailable,
		observability_views,
		observability_hash,
	} from '@svarness/view';
	import { load_report, parse_hash } from './report.ts';
	import Overview from './overview.svelte';
	import Sessions from './sessions.svelte';
	import Tools from './tools.svelte';

	let { hash }: { hash: string } = $props();

	const where = $derived(parse_hash(hash));
</script>

{#snippet loading()}
	<p class="muted">Loading…</p>
{/snippet}

{#snippet failed()}
	<p class="danger">{observability_unavailable}</p>
{/snippet}

<main class="usage-page observability">
	<h1>{observability_title}</h1>
	<nav class="tabs" aria-label="Observability views">
		{#each observability_views as v (v.id)}
			<a
				href={observability_hash({ ...where, view: v.id })}
				aria-current={where.view === v.id ? 'page' : undefined}
				>{v.label}</a
			>
		{/each}
		<span class="spacer"></span>
		{#each observability_ranges as r (r)}
			<a
				href={observability_hash({ ...where, range: r })}
				aria-current={where.range === r ? 'true' : undefined}
				title={observability_range_labels[r]}>{r}</a
			>
		{/each}
	</nav>
	{#if where.view === 'overview'}
		{#await load_report({ ...where, view: 'overview' })}
			{@render loading()}
		{:then data}
			<Overview {data} />
		{:catch}
			{@render failed()}
		{/await}
	{:else if where.view === 'sessions'}
		{#await load_report({ ...where, view: 'sessions' })}
			{@render loading()}
		{:then data}
			<Sessions
				{data}
				search={where.search}
				workspace={where.workspace}
				onfilter={(filter) =>
					(location.hash = observability_hash({
						...where,
						...filter,
					}))}
			/>
		{:catch}
			{@render failed()}
		{/await}
	{:else}
		{#await load_report({ ...where, view: 'tools' })}
			{@render loading()}
		{:then data}
			<Tools {data} />
		{:catch}
			{@render failed()}
		{/await}
	{/if}
</main>
