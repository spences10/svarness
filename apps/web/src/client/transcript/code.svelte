<script lang="ts">
	import { language_of } from '@svarness/view';
	import HighlightedCode from './highlighted-code.svelte';

	let {
		code,
		info,
		streaming = false,
	}: { code: string; info?: unknown; streaming?: boolean } = $props();

	const language = $derived(language_of(info));
	const label = $derived(typeof info === 'string' ? info.trim() : '');

	// A closing newline is not part of the code.
	const body = $derived(code.replace(/\n$/, ''));
</script>

<figure class="code">
	{#if label}<figcaption>{label}</figcaption>{/if}
	<pre><HighlightedCode code={body} {language} {streaming} /></pre>
</figure>
