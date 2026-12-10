<script lang="ts">
	import {
		MarkdownDocument,
		user_markdown,
	} from '@svarness/markdown';
	import Markdown from './markdown.svelte';

	let { text }: { text: string } = $props();

	// What the person typed, as markdown that cannot run a directive.
	const doc = $derived(MarkdownDocument.parse(user_markdown(text)));
</script>

<Markdown node={doc.root} />
