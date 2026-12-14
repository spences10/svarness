<script lang="ts">
	import { observability_ranges } from '@svarness/core';
	import {
		observability_hash,
		observability_range_labels,
		observability_title,
		observability_unavailable,
		observability_views,
	} from '@svarness/view';
	import { getAbortSignal } from 'svelte';
	import Tooltips from '../primitives/tooltips.svelte';
	import Overview from './overview.svelte';
	import {
		load_report,
		parse_hash,
		type ObservabilityData,
	} from './report.ts';
	import Sessions from './sessions.svelte';
	import Tools from './tools.svelte';

	let { hash, revision = 0 }: { hash: string; revision?: number } =
		$props();

	const where = $derived(parse_hash(hash));
	let report = $state.raw<ObservabilityData>();
	let failed = $state(false);

	// Navigation cancels a request. Live updates keep the last result
	// mounted and coalesce pushes that arrive during a slow read.
	$effect(() => {
		const target = where;
		const signal = getAbortSignal();
		let pending = false;
		let dirty = false;
		report = undefined;
		failed = false;

		async function refresh() {
			if (pending) {
				dirty = true;

				return;
			}

			pending = true;

			do {
				dirty = false;

				try {
					const result = await load_report(target, signal);

					if (signal.aborted) return;
					report = result;
					failed = false;
				} catch {
					if (signal.aborted) return;
					failed = true;
				}
			} while (dirty);

			pending = false;
		}

		$effect(() => {
			void revision;
			void refresh();
		});
	});
</script>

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
		<Tooltips>
			{#snippet children(Trigger)}
				{#each observability_ranges as r (r)}
					<Trigger payload={observability_range_labels[r]}>
						{#snippet child({ props })}
							<a
								{...props}
								href={observability_hash({ ...where, range: r })}
								aria-current={where.range === r ? 'true' : undefined}
								>{r}</a
							>
						{/snippet}
					</Trigger>
				{/each}
			{/snippet}
		</Tooltips>
	</nav>
	{#if failed}
		<p role="alert" class="danger">{observability_unavailable}</p>
	{/if}
	{#if report?.view === 'overview'}
		<Overview data={report.data} range={where.range} />
	{:else if report?.view === 'sessions'}
		<Sessions
			data={report.data}
			{where}
			onfilter={(filter) =>
				(location.hash = observability_hash({ ...where, ...filter }))}
		/>
	{:else if report?.view === 'tools'}
		<Tools data={report.data} />
	{:else if !failed}
		<p class="muted" role="status">Loading…</p>
	{/if}
</main>
