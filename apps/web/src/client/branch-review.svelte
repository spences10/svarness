<script lang="ts">
	import {
		branch_busy_text,
		branch_commits_text,
		branch_loading_text,
		branch_no_diff_text,
		branch_review_help_text,
		branch_review_title,
	} from '@svarness/view';
	import type { WireBranch } from '../wire.ts';
	import DiffView from './directives/diff-view.svelte';

	let {
		branch,
		label = '',
		onact,
	}: {
		branch: WireBranch;
		// The agent it waits for and how many more wait behind it.
		label?: string;
		onact: (action: 'merge' | 'keep' | 'discard') => void;
	} = $props();

	const idle = $derived(!branch.loading && !branch.busy);
</script>

<section
	class="card review tone-warning"
	aria-label="Review branch"
	aria-busy={!idle}
>
	<header>
		<strong>{branch_review_title(branch.branch)}</strong>
		<span class="muted">{branch_commits_text(branch.commits)}</span>
	</header>
	{#if label}<p class="muted">{label}</p>{/if}
	<p class="muted">{branch_review_help_text}</p>
	{#if branch.error}<p class="error" role="alert">
			{branch.error}
		</p>{/if}
	{#if branch.loading}
		<p class="muted">{branch_loading_text}</p>
	{:else if !branch.files.length}
		<p class="muted">{branch_no_diff_text}</p>
	{:else}
		{#each branch.files as file (file.path)}
			<h3 class="diff-file">
				{file.path}{#if file.note}
					{' '}<span class="muted">{file.note}</span>{/if}
			</h3>
			<DiffView lines={file.lines} path={file.path} max_lines={60} />
		{/each}
	{/if}
	<footer>
		{#if branch.busy}
			<span class="muted">{branch_busy_text}</span>
		{:else}
			<button
				type="button"
				class="primary"
				aria-keyshortcuts="y"
				disabled={!idle}
				onclick={() => onact('merge')}>Merge</button
			>
			<button
				type="button"
				aria-keyshortcuts="k"
				disabled={!idle}
				onclick={() => onact('keep')}>Keep</button
			>
			<button
				type="button"
				class="danger-button"
				aria-keyshortcuts="d"
				disabled={!idle}
				onclick={() => onact('discard')}>Discard</button
			>
		{/if}
	</footer>
</section>
