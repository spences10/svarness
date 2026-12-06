<script lang="ts">
	import { diff_rows, path_language } from '@svarness/view';

	let {
		lines,
		path = '',
		max_lines = 40,
	}: {
		lines: readonly string[];
		// Picks the highlight language by extension.
		path?: string;
		max_lines?: number;
	} = $props();

	const rows = $derived(diff_rows(lines, path_language(path)));
	const shown = $derived(rows.slice(0, max_lines));
	const rest = $derived(rows.slice(max_lines));
</script>

{#snippet render(items: typeof rows)}
	{#each items as row, i (i)}<span class="diff-{row.kind}"
			>{row.marker}{#each row.segments as segment, j (j)}{#if segment.token}<span
						class="tok-{segment.token}">{segment.text}</span
					>{:else}{segment.text}{/if}{/each}{'\n'}</span
		>{/each}
{/snippet}

<pre class="diff">{@render render(shown)}</pre>
{#if rest.length}
	<details class="diff-more">
		<summary>… {rest.length} more lines</summary>
		<pre class="diff">{@render render(rest)}</pre>
	</details>
{/if}
