<script lang="ts">
	import type { ObservabilitySessions } from '@svarness/core';
	import SessionTable from './session-table.svelte';

	let {
		data,
		search,
		workspace,
		onfilter,
	}: {
		data: ObservabilitySessions;
		search: string;
		workspace: string;
		onfilter(filter: { search: string; workspace: string }): void;
	} = $props();

	let typed = $derived(search);
</script>

<form
	class="filters"
	onsubmit={(event) => {
		event.preventDefault();
		onfilter({ search: typed.trim(), workspace });
	}}
>
	<input
		type="search"
		placeholder="Search sessions (Enter)"
		aria-label="Search sessions"
		bind:value={typed}
	/>
	<select
		aria-label="Workspace"
		value={workspace}
		onchange={(event) =>
			onfilter({
				search: typed.trim(),
				workspace: event.currentTarget.value,
			})}
	>
		<option value="">All workspaces</option>
		{#each data.workspaces as w (w)}
			<option value={w}>{w}</option>
		{/each}
	</select>
</form>
<section class="card">
	<SessionTable sessions={data.sessions} />
</section>
