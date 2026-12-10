<script lang="ts">
	import {
		agent_line,
		panel_rows,
		window_start,
	} from '@svarness/app/agent/line';
	import type { AgentNav } from '@svarness/app/agent/nav.svelte';
	import {
		agents_title_text,
		type AgentRow,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';

	let {
		agents,
		theme,
		width,
	}: {
		agents: AgentNav;
		theme: Theme;
		width: number;
	} = $props();

	const rows = $derived(agents.rows);
	const start = $derived(window_start(rows.length, agents.selected));
	const shown = $derived(rows.slice(start, start + panel_rows));
	const more = $derived(rows.length - shown.length);

	function tone(row: AgentRow, chosen: boolean) {
		if (chosen) return theme.accent;

		return row.finished || row.status === 'idle'
			? theme.muted
			: theme.text;
	}
</script>

{#if rows.length}
	<box flexShrink={0}>
		<text
			fg={theme.muted}
			content={agents_title_text + (more ? ` · ${more} more` : '')}
		></text>
		{#each shown as row, i (row.saved_id ?? row.name)}
			<box flexDirection="row" height={1}>
				<text
					fg={tone(row, start + i === agents.selected)}
					selectable={false}
					onMouseDown={(e) => {
						if (e.button === MouseButton.LEFT)
							agents.open(row.saved_id ?? row.name);
					}}
					content={agent_line(
						row,
						width - 2,
						start + i === agents.selected,
						row.saved_id
							? row.saved_id === agents.viewed?.saved_id
							: row.name === agents.viewed?.name,
					)}
				></text>
			</box>
		{/each}
	</box>
{/if}
