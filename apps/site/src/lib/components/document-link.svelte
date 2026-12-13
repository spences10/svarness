<!-- A link in a markdown document. One to another site opens a new tab. -->
<script lang="ts">
	import { docs_copy } from '#lib/messaging.ts';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import Icon from './icon.svelte';

	let { href, children, ...rest }: HTMLAnchorAttributes = $props();
	const external = $derived(/^https?:/.test(href ?? ''));
</script>

{#if external}
	<a {...rest} {href} target="_blank" rel="noopener noreferrer">
		{@render children?.()}<span
			class="ms-[0.1em] inline-block no-underline"
			><Icon name="external" size={13} /></span
		><span class="sr-only">{docs_copy.new_tab}</span>
	</a>
{:else}
	<a {...rest} {href}>{@render children?.()}</a>
{/if}
