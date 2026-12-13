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
		{@render children?.()}<span class="out"
			><Icon name="external" size={13} /></span
		><span class="visually-hidden">{docs_copy.new_tab}</span>
	</a>
{:else}
	<a {...rest} {href}>{@render children?.()}</a>
{/if}

<style>
	.out {
		margin-inline-start: 0.1em;
		font-size: 0.8em;
		text-decoration: none;
		display: inline-block;
	}
</style>
