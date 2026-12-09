<script lang="ts">
	import { agents_title_text, type AgentRow } from '@svarness/view';

	let {
		rows,
		selected,
		viewing,
		onopen,
	}: {
		rows: readonly AgentRow[];
		// The row the keys act on, if the panel has them.
		selected: number | undefined;
		// The agent whose conversation shows, if any.
		viewing: string | null;
		onopen: (name: string) => void;
	} = $props();
</script>

{#if rows.length}
	<section class="agents" aria-label={agents_title_text}>
		<h2>{agents_title_text}</h2>
		<ul>
			{#each rows as row, i (row.saved_id ?? row.name)}
				<li
					class:selected={i === selected}
					class:viewing={(row.saved_id ?? row.name) === viewing}
					class:finished={row.finished}
				>
					<button
						type="button"
						aria-keyshortcuts="Enter"
						aria-current={(row.saved_id ?? row.name) === viewing}
						onclick={() => onopen(row.saved_id ?? row.name)}
					>
						<span class="name">{row.name}</span>
						<span class="state">{row.status}</span>
						<span class="detail">{row.detail}</span>
						{#if row.branch}<span class="branch">{row.branch}</span
							>{/if}
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
