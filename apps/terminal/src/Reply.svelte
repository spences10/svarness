<script lang="ts">
	import { MarkdownDocument } from '@sth/markdown';
	import { untrack } from 'svelte';
	import Markdown from './Markdown.svelte';
	import type { Theme } from './theme';

	let {
		text,
		streaming,
		theme,
	}: { text: string; streaming: boolean; theme: Theme } = $props();

	// One document per reply: it takes only the new suffix while the text grows.
	const doc = new MarkdownDocument();
	$effect.pre(() => {
		const current = text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});
</script>

<box marginTop={1} flexShrink={0}>
	<Markdown node={doc.root} {theme} {streaming} />
</box>
