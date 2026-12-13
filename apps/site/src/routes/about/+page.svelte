<script lang="ts">
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { site } from '#lib/site.ts';
	import { resolve } from '$app/paths';

	const title = 'Why I built svarness';
</script>

<Seo
	{title}
	path="/about"
	description="Scott Spence on rendering Svelte components in a terminal, and why a terminal coding agent has a browser twin."
/>

<main
	class="mx-auto max-w-page px-gutter py-[clamp(2.5rem,6vw,5rem)]"
>
	<article class="prose">
		<h1>{title}</h1>
		<p class="font-mono text-muted-foreground italic">Scott Spence</p>

		<p>
			I wanted to know what a Svelte component could do in a terminal.
			A coding agent is a good way to find out, because you never
			quite know what it’s going to have to display next.
		</p>

		<p>
			Take a question like “Which files in this project are the
			longest?” I could have the model write out a list. But I’ve got
			a component that draws a chart, so why not let the model use it?
		</p>

		<p>
			The name is a contraction of <strong>Sv</strong>elte and h<strong
				>arness</strong
			>.
		</p>

		<h2>Why build a browser version?</h2>
		<p>
			I built the <a href={resolve('/browser')}>browser twin</a> to help
			work out which components we could render in the terminal. With the
			same reply on both screens, I could see what happened to a table,
			a file tree or a diff when it had to fit into a grid of characters.
		</p>

		<p>
			It turned out to be handy in its own right. You can open <code
				>/web</code
			>
			for a wider look at a diff or to dig through a session’s
			<a href={doc_path('observability')}>trace</a>. The session still
			runs in the terminal.
		</p>

		<h2>What a reply can do</h2>
		<p>
			The part I find interesting is what happens after the agent
			answers. Ask it to watch a file, pin the result and carry on
			with something else. When the file changes, the copy you’re
			looking at changes too. You don’t need to ask the agent to read
			it again.
		</p>

		<p>
			A <a href={doc_path('views')}>custom view</a> goes a step
			further. The model can describe a layout using a small set of
			Svelte components. A read-only script supplies the data. In the
			offline tour, type <code>make a view</code> to see that file-size
			chart made from the files in the demo folder.
		</p>

		<h2>Under the hood</h2>
		<p>
			<a href="https://svelte.dev/">Svelte</a> handles the components
			and <a href="https://opentui.com/">OpenTUI</a> draws them in the
			terminal. I’ve borrowed a lot from
			<a href="https://pi.dev/">Pi</a>, including the idea that you
			can use your own extensions to change how the agent works.
			svarness uses <code>pi-ai</code> to talk to models.
		</p>

		<p>
			If you’re curious, start with <a
				href={`${site.repository}/tree/main/packages/ui/src`}
				>the shared components</a
			>
			or <a href={doc_path('getting-started')}>try the tour</a>.
		</p>
	</article>
</main>
