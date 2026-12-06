<script lang="ts">
	import type { WireChange } from '../../wire';
	import DiffView from './diff-view.svelte';

	let { change }: { change: WireChange } = $props();

	const added = $derived(
		change.diff.filter((l) => l.startsWith('+ ')).length,
	);

	const removed = $derived(
		change.diff.filter((l) => l.startsWith('- ')).length,
	);

	const label = $derived(
		{
			pending: 'Awaiting review',
			applying: 'Writing',
			applied: change.created ? 'Created' : 'Edited',
			declined: 'Declined',
			stale: 'Changed on disk, not written',
			failed: 'Failed',
			reverted: 'Reverted',
		}[change.status],
	);

	const tone = $derived.by(() => {
		const { status } = change;

		if (status === 'applied') return 'success';

		if (status === 'pending' || status === 'applying')
			return 'warning';

		if (status === 'declined' || status === 'reverted')
			return 'muted';

		return 'danger';
	});
</script>

<section class="card change tone-{tone}">
	<header>
		<strong>{label}</strong>
		<span class:struck={change.status === 'reverted'}
			>{change.path}</span
		>
		{#if !change.omitted && change.status !== 'reverted'}
			<span class="added">+{added}</span>
			<span class="removed">−{removed}</span>
		{/if}
	</header>
	{#if change.error}<p class="danger">{change.error}</p>{/if}
	{#if change.omitted}
		<p class="muted">diff not saved</p>
	{:else if change.status !== 'declined' && change.status !== 'reverted'}
		<DiffView lines={change.diff} path={change.path} />
	{/if}
</section>
