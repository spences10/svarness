<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import { observability_ranges } from '@svarness/domain';
	import {
		observability_hash,
		observability_range_labels,
		observability_title,
		observability_unavailable,
		observability_views,
		parse_observability_route,
	} from '@svarness/presentation';
	import { getAbortSignal } from 'svelte';
	import Tooltips from '../primitives/tooltips.svelte';
	import Overview from './overview.svelte';
	import { load_report, type ObservabilityData } from './report.ts';
	import Sessions from './sessions.svelte';
	import Tools from './tools.svelte';

	let { hash, revision }: { hash: string; revision: number } =
		$props();

	const where = $derived(parse_observability_route(hash));
	let report = $state.raw<ObservabilityData>();
	let failed = $state(false);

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

<main class="observability">
	<h1>{observability_title}</h1>
	<nav class="tabs" aria-label="Observability views">
		{#each observability_views as v (v.id)}
			<Button
				variant="ghost"
				href={observability_hash({ ...where, view: v.id })}
				aria-current={where.view === v.id ? 'page' : undefined}
			>
				{v.label}
			</Button>
		{/each}
		<span class="spacer"></span>
		<Tooltips>
			{#snippet children(Trigger)}
				{#each observability_ranges as r (r)}
					<Trigger payload={observability_range_labels[r]}>
						{#snippet child({ props })}
							<Button
								variant="ghost"
								{...props}
								href={observability_hash({ ...where, range: r })}
								aria-current={where.range === r ? 'true' : undefined}
							>
								{r}
							</Button>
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
