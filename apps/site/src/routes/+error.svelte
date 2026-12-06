<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} | svarness</title>
</svelte:head>

<div class="error">
	<h1>{page.status} {chrome_copy.not_found.title}</h1>
	<p>{chrome_copy.not_found.body}</p>
	<p><a href={resolve('/docs')}>{chrome_copy.docs}</a></p>
</div>

<style>
	.error {
		display: grid;
		gap: 1rem;
		max-width: var(--measure);
		padding: 4rem clamp(1rem, 4vw, 2.5rem);
	}

	h1 {
		font-family: var(--font-mono);
		font-size: 2rem;
		color: var(--heading);
	}
</style>
