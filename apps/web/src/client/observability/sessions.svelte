<script lang="ts">
	import type { ObservabilitySessions } from '@svarness/core';
	import { get_app } from '../context.ts';
	import {
		project_label,
		type ObservabilityLocation,
	} from './report.ts';
	import SessionTable from './session-table.svelte';

	const { dashboard } = get_app();

	let {
		data,
		where,
		onfilter,
	}: {
		data: ObservabilitySessions;
		where: ObservabilityLocation;
		onfilter(filter: { search: string; workspace: string }): void;
	} = $props();

	let typed = $derived(where.search);

	// Keep a selected project visible even in a range with no events.
	const projects = $derived([
		...new Set([where.workspace, ...data.workspaces].filter(Boolean)),
	]);

	function filter(workspace: string) {
		onfilter({ search: typed.trim(), workspace });
	}
</script>

<form
	class="filters"
	onsubmit={(event) => {
		event.preventDefault();
		filter(where.workspace);
	}}
>
	<input
		type="search"
		placeholder={dashboard
			? 'Search name, ID, path or model (Enter)'
			: 'Search session ID or path (Enter)'}
		aria-label="Search sessions"
		bind:value={typed}
	/>
	<select
		aria-label="Project"
		value={where.workspace}
		onchange={(event) => filter(event.currentTarget.value)}
	>
		<option value="">All projects</option>
		{#each projects as path (path)}
			<option value={path}>{project_label(path)} · {path}</option>
		{/each}
	</select>
</form>
<section class="card">
	<SessionTable sessions={data.sessions} range={where.range} />
</section>
