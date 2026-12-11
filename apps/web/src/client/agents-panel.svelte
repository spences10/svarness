<script lang="ts">
	import {
		agent_parent_text,
		agent_row_text,
		agents_title_text,
		no_agents_text,
		type AgentRow,
	} from '@svarness/view';
	import type { PageAgents } from './extensions/index.ts';

	let {
		rows,
		agents,
		focus,
	}: {
		rows: readonly AgentRow[];
		agents: PageAgents;
		focus(): void;
	} = $props();

	const picker = $derived(agents.picker);

	function modal(dialog: HTMLDialogElement) {
		dialog.showModal();
		dialog
			.querySelector<HTMLButtonElement>('[aria-current="true"]')
			?.focus();

		return () => {
			dialog.close();
			focus();
		};
	}

	const focus_row = (button: HTMLButtonElement) => button.focus();
</script>

{#snippet entry(
	label: string,
	selected: boolean,
	open: () => void,
	finished = false,
)}
	<li class={{ selected, finished }}>
		<button
			type="button"
			aria-keyshortcuts="Enter"
			aria-current={selected}
			tabindex={selected ? 0 : -1}
			{@attach selected && focus_row}
			onclick={open}>{label}</button
		>
	</li>
{/snippet}

{#if picker.active}
	<dialog
		class="agents"
		closedby="any"
		aria-label={agents_title_text}
		{@attach modal}
		oncancel={(event) => {
			event.preventDefault();
			picker.close();
		}}
		onkeydowncapture={(event) => {
			if (agents.key(event)) {
				event.preventDefault();
				event.stopPropagation();
			}
		}}
	>
		<h2>{agents_title_text}</h2>
		<ul>
			{#if picker.has_parent}
				{@render entry(
					agent_parent_text,
					picker.parent_selected,
					() => void agents.parent(),
				)}
			{/if}
			{#each rows as row, i (row.saved_id ?? row.name)}
				{@render entry(
					agent_row_text(row),
					i === picker.selected,
					() => void agents.open(row.saved_id ?? row.name),
					row.finished,
				)}
			{:else}
				{#if !picker.has_parent}<li>{no_agents_text}</li>{/if}
			{/each}
		</ul>
		<p class="agents-hint">{picker.hint}</p>
	</dialog>
{/if}
