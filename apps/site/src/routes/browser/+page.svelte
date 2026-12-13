<script lang="ts">
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { resolve } from '$app/paths';
</script>

<Seo
	title="Browser twin"
	path="/browser"
	description="Open the current terminal session in a local browser tab with /web. Try a scripted walkthrough of the browser controls."
/>

<main
	class="mx-auto max-w-page px-gutter [--space:clamp(2rem,4vw,4rem)]"
>
	<header class="max-w-measure py-(--space)">
		<h1 class="font-mono text-[clamp(1.75rem,4vw,2.5rem)] font-bold">
			Browser twin
		</h1>
		<p class="mt-4 text-lg text-secondary-foreground">
			Type <code class="text-code">/web</code> in svarness to open the current
			session in a local browser tab. Keep the terminal running. You can
			send a message from either screen and see the reply on both.
		</p>
		<p class="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-sm">
			<a href={doc_path('web')}>Browser controls and privacy</a><a
				href={resolve('/')}>Back to the homepage</a
			>
		</p>
	</header>
	<LiveReel />
</main>
