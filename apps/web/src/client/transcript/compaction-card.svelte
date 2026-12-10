<script lang="ts">
	import type { Compaction } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import { compaction_label } from '@svarness/view';
	import Markdown from './markdown.svelte';

	let { compaction }: { compaction: Compaction } = $props();

	const doc = $derived(MarkdownDocument.parse(compaction.summary));
</script>

<!-- Above the first kept message: the turns before it reach the model as this summary. -->
<details class="compaction">
	<summary>{compaction_label(compaction)}</summary>
	<div class="compaction-text">
		<Markdown node={doc.root} streaming={false} />
	</div>
</details>
