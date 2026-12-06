<script lang="ts">
	import type { WirePending } from '../wire';
	import DiffView from './directives/DiffView.svelte';

	let {
		pending,
		onapprove,
		onapprove_all,
		ondecline,
	}: {
		pending: WirePending;
		onapprove: (after?: string) => void;
		onapprove_all: (after?: string) => void;
		ondecline: () => void;
	} = $props();

	let editing = $state(false);
	let draft = $state('');

	// The edit follows the change; a different change starts over.
	let draft_path = '';

	$effect(() => {
		if (pending.path !== draft_path) {
			draft_path = pending.path;
			editing = false;
		}
	});

	const amended = $derived(editing && draft !== pending.after);
	const edited = () => (amended ? draft : undefined);
</script>

<section class="card review tone-warning" aria-label="Review change">
	<header>
		<strong>Review</strong>
		<span>{pending.path}</span>
		<span class="muted">{pending.created ? 'new file' : 'edit'}</span>
	</header>
	{#if editing}
		<textarea
			class="edit"
			bind:value={draft}
			rows="12"
			spellcheck="false"
			aria-label="Edit the new contents of {pending.path}"></textarea>
	{:else}
		<DiffView lines={pending.diff} max_lines={60} />
	{/if}
	<footer>
		<button
			type="button"
			class="primary"
			onclick={() => onapprove(edited())}
			>Apply{amended ? ' edited' : ''}</button
		>
		<button type="button" onclick={() => onapprove_all(edited())}
			>Apply all</button
		>
		{#if editing}
			<button type="button" onclick={() => (editing = false)}
				>Cancel edit</button
			>
		{:else}
			<button
				type="button"
				onclick={() => {
					draft = pending.after;
					editing = true;
				}}>Edit</button
			>
		{/if}
		<button type="button" class="danger-button" onclick={ondecline}
			>Decline</button
		>
	</footer>
</section>
