<script lang="ts">
	import type { Theme } from '@svarness/view';
	import { notice_parts } from './notice';

	let { notice, theme }: { notice: string; theme: Theme } = $props();

	const lines = $derived(notice_parts(notice));
</script>

<!-- URLs render as terminal hyperlinks (OSC 8). -->
{#if notice}<box marginTop={1} flexShrink={0}
		>{#each lines as parts, l (l)}<text
				fg={theme.text}
				whiteSpace="pre"
				>{#each parts as part, i (i)}{#if part.url}<a
							href={part.text}
							fg={theme.accent}>{part.text}</a
						>{:else}{part.text}{/if}{/each}</text
			>{/each}</box
	>{/if}
