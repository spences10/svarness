<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import Input from '#lib/components/ui/input/input.svelte';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import type { ObservabilitySessions } from '@svarness/domain';
	import type { ObservabilityLocation } from '@svarness/presentation';
	import { project_label } from './report.ts';
	import SessionTable from './session-table.svelte';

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
	<Input
		type="search"
		placeholder="Search name, ID, path or model (Enter)"
		aria-label="Search sessions"
		bind:value={typed}
	/>
	<NativeSelect.Root
		aria-label="Project"
		value={where.workspace}
		onchange={(event) => filter(event.currentTarget.value)}
	>
		<NativeSelect.Option value="">All projects</NativeSelect.Option>
		{#each projects as path (path)}
			<NativeSelect.Option value={path}>
				{project_label(path)}: {path}
			</NativeSelect.Option>
		{/each}
	</NativeSelect.Root>
</form>
<Card.Root>
	<SessionTable sessions={data.sessions} range={where.range} />
</Card.Root>
