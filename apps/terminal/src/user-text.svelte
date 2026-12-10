<script lang="ts">
	import {
		MarkdownDocument,
		user_markdown,
	} from '@svarness/markdown';
	import type { Theme } from '@svarness/view';
	import Markdown from './markdown.svelte';

	let {
		text,
		theme,
		width,
	}: { text: string; theme: Theme; width: number } = $props();

	// What the person typed, as markdown that cannot run a directive.
	const doc = $derived(MarkdownDocument.parse(user_markdown(text)));
</script>

<Markdown node={doc.root} {theme} fg={theme.user} {width} />
