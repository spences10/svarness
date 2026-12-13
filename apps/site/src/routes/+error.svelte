<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} | svarness</title>
</svelte:head>

<div
	class="grid max-w-measure gap-4 px-[clamp(1rem,4vw,2.5rem)] py-16"
>
	<h1 class="font-mono text-[2rem] font-bold text-heading">
		{page.status}
		{chrome_copy.not_found.title}
	</h1>
	<p>{chrome_copy.not_found.body}</p>
	<p><a href={resolve('/docs')}>{chrome_copy.docs}</a></p>
</div>
