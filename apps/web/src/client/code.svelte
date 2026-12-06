<script lang="ts">
	import { highlight, language_of } from '@svarness/view';

	let {
		code,
		info,
		streaming = false,
	}: { code: string; info?: unknown; streaming?: boolean } = $props();

	const language = $derived(language_of(info));
	const label = $derived(typeof info === 'string' ? info.trim() : '');

	// A closing newline is not part of the code.
	const body = $derived(code.replace(/\n$/, ''));
	const segments = $derived(highlight(body, language, streaming));
</script>

<figure class="code">
	{#if label}<figcaption>{label}</figcaption>{/if}
	<pre><code
			>{#each segments as segment, i (i)}{#if segment.token}<span
						class="tok-{segment.token}">{segment.text}</span
					>{:else}{segment.text}{/if}{/each}</code
		></pre>
</figure>
