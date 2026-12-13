<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<main
	class="mx-auto max-w-page px-gutter pt-[clamp(1rem,4vw,3rem)] pb-16 wrap-anywhere"
>
	{@render children()}
</main>
