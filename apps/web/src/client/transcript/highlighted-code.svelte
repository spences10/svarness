<script lang="ts">
	import { highlight } from '@svarness/view';

	let {
		code,
		language,
		streaming = false,
	}: {
		code: string;
		language?: string;
		streaming?: boolean;
	} = $props();

	const segments = $derived(highlight(code, language, streaming));
</script>

<code
	>{#each segments as segment, i (i)}{#if segment.token}<span
				class="tok-{segment.token}">{segment.text}</span
			>{:else}{segment.text}{/if}{/each}</code
>
