<script lang="ts">
	import { review_note } from '@svarness/view';
	import type { WirePending } from '../wire.ts';
	import DiffView from './directives/diff-view.svelte';

	let {
		pending,
		label = '',
		onapprove,
		onapprove_all,
		ondecline,
	}: {
		pending: WirePending;
		// The agent it waits for and how many more wait behind it.
		label?: string;
		onapprove: (after?: string) => void;
		onapprove_all: (after?: string) => void;
		ondecline: () => void;
	} = $props();

	let draft = $state('');

	// The edit follows the change: a different change starts over. A
	// $derived that is assigned to resets when its dependency changes
	// and still takes assignments from the buttons.
	let editing = $derived.by(() => {
		void pending.path;

		return false;
	});

	const amended = $derived(editing && draft !== pending.after);
	const edited = () => (amended ? draft : undefined);
</script>

<section class="card review tone-warning" aria-label="Review change">
	<header>
		<strong>Review</strong>
		<span>{pending.path}</span>
		<span class="muted"
			>{pending.created ? 'new file' : 'edit'}{review_note(
				pending,
			)}</span
		>
	</header>
	{#if label}<p class="muted">{label}</p>{/if}
	{#if editing}
		<textarea
			class="edit"
			bind:value={draft}
			rows="12"
			spellcheck="false"
			aria-label="Edit the new contents of {pending.path}"></textarea>
	{:else}
		<DiffView
			lines={pending.diff}
			path={pending.path}
			max_lines={60}
		/>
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
