<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<main>
	{@render children()}
</main>

<style>
	main {
		--rule: 1px solid var(--hairline);
		max-width: var(--page-width);
		margin-inline: auto;
		padding: clamp(1rem, 4vw, 3rem) var(--gutter) 4rem;
		overflow-wrap: anywhere;
	}
</style>
