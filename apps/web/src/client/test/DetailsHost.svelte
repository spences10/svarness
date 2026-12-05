<script lang="ts">
	// Test-only: Details drawn with a Box that clicks itself.
	import type { MarkdownNode } from '@sth/markdown';
	import { set_primitives } from '@sth/ui';
	import Details from '@sth/ui/Details.svelte';
	import { css_theme } from '@sth/view';
	import { web_primitives } from '../primitives';
	import ClickBox from './ClickBox.svelte';

	let { node }: { node: MarkdownNode } = $props();

	set_primitives({ ...web_primitives(), Box: ClickBox });
</script>

<Details {node} args={{ summary: 'Full log' }} theme={css_theme} />
