<script lang="ts">
	let {
		lines,
		max_lines = 40,
	}: { lines: readonly string[]; max_lines?: number } = $props();

	const shown = $derived(lines.slice(0, max_lines));
	const rest = $derived(lines.slice(max_lines));

	const kind = (line: string) => {
		if (line.startsWith('+ ')) return 'add';

		if (line.startsWith('- ')) return 'del';

		if (line.startsWith('@@')) return 'hunk';

		return line.startsWith('\\') ? 'note' : 'ctx';
	};
</script>

{#snippet rows(items: readonly string[])}
	{#each items as line, i (i)}<span class="diff-{kind(line)}"
			>{line + '\n'}</span
		>{/each}
{/snippet}

<pre class="diff">{@render rows(shown)}</pre>
{#if rest.length}
	<details class="diff-more">
		<summary>… {rest.length} more lines</summary>
		<pre class="diff">{@render rows(rest)}</pre>
	</details>
{/if}
