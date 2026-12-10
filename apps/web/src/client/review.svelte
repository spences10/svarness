<script lang="ts">
	import type { CommandRun } from '@svarness/core';
	import { review_view } from '@svarness/view';
	import type { WireBranch, WirePending } from '../wire.ts';
	import DiffView from './directives/diff-view.svelte';

	// The one review card: a file change, a command or tool call, or the
	// question whether to merge a branch an agent left.
	let {
		pending,
		run,
		branch,
		label = '',
		onact,
	}: {
		pending?: WirePending | null;
		run?: CommandRun | null;
		branch?: WireBranch | null;
		// The agent it waits for and how many more wait behind it.
		label?: string;
		onact: (
			action: 'approve' | 'approve_all' | 'decline',
			after?: string,
		) => void;
	} = $props();

	const view = $derived(
		review_view({
			change: pending ?? undefined,
			run: run ?? undefined,
			branch: branch
				? { ...branch, error: branch.error ?? undefined }
				: undefined,
		}),
	);

	let draft = $state('');

	// The edit follows the change: a different change starts over. A
	// $derived that is assigned to resets when its dependency changes
	// and still takes assignments from the buttons.
	let editing = $derived.by(() => {
		void pending?.path;

		return false;
	});

	const amended = $derived(editing && draft !== pending?.after);
	const edited = () => (amended ? draft : undefined);

	const edit = () => {
		draft = pending?.after ?? '';
		editing = !editing;
	};

	// The keys the buttons name, as in the terminal, outside a text field.
	function key(event: KeyboardEvent) {
		const typing =
			event.target instanceof HTMLElement &&
			!!event.target.closest('textarea, input');

		if (typing || event.ctrlKey || event.metaKey || event.altKey)
			return;

		if (view.busy) return;
		else if (event.key === 'y') onact('approve', edited());
		else if (event.key === 'a' && view.approve_all)
			onact('approve_all', edited());
		else if (event.key === 'e' && pending) edit();
		else if (event.key === 'n') onact('decline');
		else return;
		event.preventDefault();
	}
</script>

<svelte:window onkeydown={key} />

<section
	class="card review tone-warning"
	aria-label="Review: {view.title}"
	aria-busy={!!view.busy}
>
	<header>
		<strong>{view.title}</strong>
		<span class:muted={!pending}>{view.detail}</span>
	</header>
	{#if label}<p class="muted">{label}</p>{/if}
	{#each view.notes as note (note)}<p class="muted">{note}</p>{/each}
	{#if view.error}<p class="error" role="alert">{view.error}</p>{/if}
	{#if pending && editing}
		<textarea
			class="edit"
			bind:value={draft}
			rows="12"
			spellcheck="false"
			aria-label="Edit the new contents of {pending.path}"></textarea>
	{:else if pending}
		<DiffView
			lines={pending.diff}
			path={pending.path}
			max_lines={60}
		/>
	{:else}
		<pre class="output">{view.body}</pre>
	{/if}
	<footer>
		{#if view.busy}
			<span class="muted">{view.busy}</span>
		{:else}
			<button
				type="button"
				class="primary"
				aria-keyshortcuts="y"
				onclick={() => onact('approve', edited())}
				>{view.approve}{amended ? ' edited' : ''}</button
			>
			{#if view.approve_all}
				<button
					type="button"
					aria-keyshortcuts="a"
					onclick={() => onact('approve_all', edited())}
					>{view.approve_all}</button
				>
			{/if}
			{#if pending}
				<button type="button" aria-keyshortcuts="e" onclick={edit}
					>{editing ? 'Cancel edit' : 'Edit'}</button
				>
			{/if}
			<button
				type="button"
				class="danger-button"
				aria-keyshortcuts="n"
				onclick={() => onact('decline')}>{view.decline}</button
			>
		{/if}
	</footer>
</section>
