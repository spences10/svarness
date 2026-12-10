<script lang="ts">
	// Test-only: Details drawn with a Box that clicks itself.
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_primitives } from '@svarness/ui';
	import Details from '@svarness/ui/details.svelte';
	import { css_code_colors } from '@svarness/view';
	import { web_primitives } from '../primitives/index.ts';
	import ClickBox from './click-box.svelte';

	let { node }: { node: MarkdownNode } = $props();

	set_primitives({ ...web_primitives(), Box: ClickBox });
</script>

<Details
	{node}
	args={{ summary: 'Full log' }}
	theme={css_code_colors}
/>
