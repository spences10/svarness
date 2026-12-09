<script lang="ts">
	import type { ColoredRun } from '@svarness/view';

	let { rows }: { rows: readonly (readonly ColoredRun[])[] } =
		$props();
</script>

<!-- Text inside <text> loses runs of spaces; content keeps them. -->
{#each rows as row, i (i)}
	<box flexDirection="row">
		{#each row as run, j (j)}
			<text fg={run.color} content={run.text}></text>
		{/each}
	</box>
{/each}
