<script lang="ts">
	import TreeList from './tree-list.svelte';
	import { text_of, view_theme, view_tree } from './views.ts';

	let { title, paths }: { title?: unknown; paths?: unknown } =
		$props();

	const theme = view_theme();
</script>

<TreeList
	entries={view_tree(paths)}
	theme={theme()}
	title={text_of(title)}
/>
