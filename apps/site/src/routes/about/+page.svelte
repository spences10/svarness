<script lang="ts">
	import HarnessHeadline from '#lib/components/harness-headline.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { chrome_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
	import Comparison from './comparison.md';
	import Features from './features.md';
</script>

<Seo
	title={chrome_copy.about}
	path="/about"
	description="svarness is an open-source terminal coding agent. Inspect changes in live replies, coordinate agents and compare models on your own code and tests."
/>

<main
	class="mx-auto max-w-page px-gutter py-[clamp(2.5rem,6vw,5rem)]"
>
	<article class="prose mx-auto">
		<h1>{chrome_copy.about}</h1>
		<p class="text-xl leading-relaxed">
			svarness is an open-source coding agent for the terminal. Pick a
			model, describe a change and inspect the edits and test results
			right in the conversation.
		</p>
		<HarnessHeadline />
		<p>
			You can also use the work you’ve just done to answer questions
			like “Could a cheaper model have fixed that?” or “Did adding a
			reviewer help?” Replay the task with different agents and judge
			the results against your own tests.
		</p>

		<h2>What a reply can do</h2>
		<div
			class="[&_table]:w-full [&_td:first-child]:w-1/3 [&_thead]:bg-card [&_th]:text-foreground max-sm:[&_td]:px-2 max-sm:[&_th]:px-2"
		>
			<Comparison />
		</div>
		<p>
			svarness uses <a href="https://mdsvex.com/">mdsvex</a> to parse
			Penguin-Flavoured Markdown (PFM) as the model streams its reply.
			<a href={doc_path('components')}>Directives</a> turn short
			pieces of Markdown into components. For example,
			<code>:status[Passed](kind=success)</code> produces the badge in the
			table above.
		</p>
		<p>
			For a custom <a href={doc_path('views')}>view</a>, the model can
			combine charts, trees and progress bars in a restricted Svelte
			template. A read-only script supplies the data. OpenTUI draws
			the result in your terminal.
		</p>

		<h2>Compare models and workflows</h2>
		<p>
			Ask in chat to <a href={doc_path('workflows')}>save a replay</a>
			with a test that fails before the fix. Try another model or run the
			same task with and without a review step. Compare pass rates, cost
			per pass and time per attempt. Save the approach that works as an
			editable <a href={doc_path('skills')}>project skill</a>.
		</p>
		<aside class="rounded-lg border bg-card p-5">
			<strong>Was a second agent worth it?</strong>
			<p class="mt-2">
				In a <a href={`${resolve('/')}?demo=workflows#showcase`}
					>TypeScript rename across several files</a
				>, both approaches passed the same checks. The solo run took
				7.1 seconds and cost 88% less than the 11.7-second run with a
				reviewer. One attempt each, on that task.
			</p>
		</aside>

		<h2>Work across sessions and projects</h2>
		<p>
			Search <a href={doc_path('sessions')}>past sessions</a> for a decision
			in the current project, or send a handoff to another open session
			on the same machine, even in a different repository.
		</p>
		<p>
			Delegate work to <a href={doc_path('agents')}
				>background agents</a
			>
			locally or in a
			<a href={doc_path('sandboxes')}
				>Daytona or Docker Cloud sandbox</a
			>. Sandbox changes come back on a separate Git branch. Follow
			the live trace in the terminal or inspect tool calls, timings
			and costs in the read-only
			<a href={doc_path('observability')}>observability dashboard</a>.
		</p>

		<h2>Make it yours</h2>
		<p>
			<a href={doc_path('talk')}>Dictate with Deepgram</a>, choose
			whether Enter queues a message or steers the current reply, and
			edit your part of the system prompt in
			<a href={doc_path('settings')}>settings</a>.
		</p>
		<p>
			svarness uses Pi’s <code>pi-ai</code> to connect to model
			providers and takes inspiration from
			<a href="https://pi.dev/">Pi</a>’s extensions. Ask it to make a
			theme to match your editor, add a tool or require confirmation
			before a command runs. Personal
			<a href={doc_path('custom-extensions')}>extensions</a> live in your
			config, outside the project.
		</p>
	</article>

	<section
		class="prose mx-auto max-w-none"
		aria-labelledby="harnesses"
	>
		<h2 id="harnesses">How coding harnesses compare</h2>
		<p class="max-w-measure">
			Compare how five terminal harnesses handle common tasks. Follow
			the links for setup details and examples.
			<span class="max-[69rem]:block min-[69rem]:hidden"
				>Scroll across to see all five.</span
			>
		</p>
		<div
			class={[
				'relative scroll-ps-28 overflow-x-auto rounded-lg border',
				'[&_table]:table [&_table]:w-full [&_table]:min-w-[64rem] [&_table]:table-fixed [&_table]:overflow-visible',
				'[&_thead]:bg-card [&_th]:text-foreground [&_tr>:nth-child(2)]:bg-primary/5',
				'[&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:w-28 [&_tr>:first-child]:bg-card [&_tr>:first-child]:font-semibold',
			]}
		>
			<Features />
		</div>
		<p>
			<a href={doc_path('getting-started')}>Try the offline demo</a> without
			an API key.
		</p>
	</section>
</main>
