<script lang="ts">
	// Test-only: Markdown drawn with the terminal's primitives, as the transcript does.
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_primitives } from '@svarness/ui';
	import Markdown from '@svarness/ui/markdown.svelte';
	import type { Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';

	let {
		node,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	set_primitives(terminal_primitives());
</script>

<Markdown {node} {theme} {streaming} />
