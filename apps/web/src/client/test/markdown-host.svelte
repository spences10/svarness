<script lang="ts">
	// Test-only: Markdown drawn with the page's primitives, as the transcript does.
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_primitives } from '@svarness/ui';
	import Markdown from '@svarness/ui/markdown.svelte';
	import { css_code_colors } from '@svarness/view';
	import { web_primitives } from '../primitives/index.ts';

	let { node }: { node: MarkdownNode } = $props();

	set_primitives(web_primitives());
</script>

<Markdown {node} theme={css_code_colors} />
