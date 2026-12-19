<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import HarnessHeadline from '#lib/components/harness-headline.svelte';
	import Icon from '#lib/components/icon.svelte';
	import MadeWithSvarness from '#lib/components/landing/made-with-svarness.svelte';
	import ModelComparison from '#lib/components/landing/model-comparison.svelte';
	import QuickStart from '#lib/components/landing/quick-start.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { chrome_copy, product } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import {
		software_data,
		website_data,
	} from '#lib/structured-data.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Seo
	description={product.description}
	path="/"
	data={[website_data, software_data]}
/>

{#snippet entry(title: string)}
	<h2
		class="font-mono text-[clamp(1.25rem,2.4vw,1.625rem)] leading-snug font-bold tracking-tight"
	>
		{title}
	</h2>
{/snippet}

<main class="mx-auto max-w-page px-gutter">
	<section
		class="grid items-center gap-x-[clamp(3rem,8vw,8rem)] gap-y-7 py-[clamp(2rem,4vw,3.75rem)] min-[53rem]:grid-cols-[1.4fr_minmax(21rem,1fr)]"
		aria-label="Introduction"
	>
		<div>
			<div class="flex flex-wrap items-baseline gap-x-5 gap-y-2">
				<h1
					class="flex items-center gap-[0.2em] font-mono text-[clamp(2.5rem,7.5vw,6rem)] leading-none font-bold tracking-[-0.045em] max-[53rem]:text-[clamp(2.5rem,12vw,4.5rem)]"
				>
					<img
						src={brand.icon}
						alt=""
						width="60"
						height="60"
						class="mt-[0.2em] size-[0.625em] shrink-0 drop-shadow-[0_0_0.5rem_color-mix(in_srgb,var(--border)_30%,transparent)]"
					/>
					<span
						class="drop-shadow-[0_0_0.75rem_color-mix(in_srgb,var(--border)_55%,transparent)]"
					>
						<span class="text-primary">
							{product.name.slice(0, 2)}
						</span>{product.name.slice(2)}
					</span>
				</h1>
				<a
					href={resolve('/changelog')}
					class="inline-flex items-center gap-1.5 font-mono text-sm text-muted-foreground no-underline hover:text-link hover:underline"
				>
					<Icon name="tag" size={15} />v{data.version}
				</a>
			</div>
			<HarnessHeadline />
			<p class="mt-4 text-xl font-bold text-foreground sm:text-2xl">
				Did that second agent actually help?
			</p>
			<p
				class="mt-2 max-w-[50ch] text-[clamp(1.0625rem,1.5vw,1.25rem)] leading-normal text-secondary-foreground"
			>
				{product.summary}
			</p>
			<div
				class="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-sm"
			>
				<a href={doc_path('getting-started')}>Getting started</a>
				<a href="#reviewer">Compare real runs ↓</a>
				<a href="#made-with-svarness">Made with svarness ↓</a>
			</div>
		</div>
		<QuickStart node={data.minimum_node} />
	</section>

	<LiveReel />

	<div
		class="mx-auto max-w-272 divide-y py-5 text-[1.0625rem] leading-relaxed text-secondary-foreground [&_h2]:text-foreground [&_code]:text-code [&_section]:grid [&_section]:gap-x-12 [&_section]:gap-y-4 [&_section]:py-[clamp(2rem,4vw,3.5rem)] md:[&_section]:grid-cols-[1fr_2fr] [&_p+p]:mt-4"
	>
		<section id="reviewer">
			<div>
				{@render entry('Was the reviewer worth it?')}
				<p class="mt-4">
					We ran the same <a href="?demo=workflows#showcase">
						TypeScript rename across several files
					</a> with and without a second agent to review the change.
				</p>
			</div>
			<div>
				<table
					class="w-full text-left tabular-nums max-sm:text-sm [&_th]:font-medium [&_tr]:border-b [&_tr>*]:py-3 [&_tr>*:not(:first-child)]:text-right"
				>
					<caption
						class="caption-bottom pt-3 text-left text-sm text-muted-foreground"
					>
						One attempt each, on this task. Both ran the same checks.
					</caption>
					<thead class="text-foreground">
						<tr>
							<th scope="col">Setup</th>
							<th scope="col">Time</th>
							<th scope="col">Cost (US¢)</th>
							<th scope="col">Checks</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<th scope="row">Solo</th>
							<td>7.1 s</td>
							<td>0.22</td>
							<td>Passed</td>
						</tr>
						<tr>
							<th scope="row">With reviewer</th>
							<td>11.7 s</td>
							<td>1.91</td>
							<td>Passed</td>
						</tr>
					</tbody>
				</table>
				<p class="mt-4">
					<strong class="text-foreground">
						The solo run cost 88% less.
					</strong>
					Would you skip the reviewer on
					<a href={doc_path('software-factories')}>
						your own project
					</a>?
				</p>
			</div>
		</section>
		<section>
			{@render entry('Do the work.')}
			<div>
				<p>
					svarness is an open-source, <a
						href={resolve('/extensions')}
					>
						extensible AI coding agent
					</a>
					for your terminal. Ask it to fix a failing test. Open the
					<a href="?demo=showreel#showcase">diff in the reply</a> or
					follow a <a href={doc_path('agents')}>background agent</a> as
					it investigates the failure.
				</p>
				<p>
					Pin a <a href={doc_path('widgets')}>
						live view of Git status
					</a>
					while the files change. Ask which tests slowed down CI and the
					model can <a href="?demo=views#showcase">build a chart</a>
					from your results.
				</p>
			</div>
		</section>
		<section id="comparison">
			<div>
				{@render entry('Question the process.')}
				<p class="mt-4">
					Could a cheaper model have fixed it? <a
						href={doc_path('workflows') + '#save-a-replay'}
					>
						Save a replay
					</a> with a test that fails before the fix. Try both models against
					the same test.
				</p>
				<p>
					We ran three TypeScript tasks through two endpoints. Both
					passed all nine attempts. The cheaper one wasn’t the faster
					one.
				</p>
			</div>
			<ModelComparison />
		</section>
		<section>
			{@render entry('Keep what works.')}
			<div>
				<p>
					“Run that fix with and without a reviewer. Show me the pass
					rate, cost per pass and time per attempt. If there’s a clear
					winner, save it as a project skill.”
				</p>
				<p>
					The <a
						href={doc_path('skills') + '#set-a-project-preference'}
					>
						skill
					</a> is a Markdown file you can edit, review and commit alongside
					your code. Ask for it by name next time.
				</p>
			</div>
		</section>
		<section id="made-with-svarness">
			<div>
				{@render entry('Made with svarness')}
				<p class="mt-4">
					One prompt, four <a href={doc_path('views')}>
						terminal views
					</a>:
				</p>
			</div>
			<div>
				<blockquote
					class="border-l-2 border-primary pl-5 font-mono text-base text-foreground"
				>
					“no, you add a load of stuff on the screen for me to look at
					please”
				</blockquote>
				<p class="mt-4">
					The model drew the first four in one reply. We tried two
					more: a koi pond and a satellite tracker. Open any view to
					see it up close and copy a prompt to try yourself.
				</p>
			</div>
			<MadeWithSvarness />
		</section>
		<section>
			{@render entry('Try the cart fix yourself')}
			<div>
				<p>
					To try the <a href="?demo=showreel#showcase">
						file edit demo
					</a>
					on your machine,
					<a href={doc_path('examples') + '#fix-a-failing-test'}>
						set up the two cart files
					</a>. Start svarness without <code>--demo</code>, connect a
					<a href={doc_path('providers')}>provider</a> and choose a model.
				</p>
				<dl
					class="my-6 grid items-baseline gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr] sm:gap-y-4 [&_dt]:font-mono [&_dt]:text-base [&_dt]:text-code [&_dd]:max-sm:mb-3"
				>
					<dt>/watch file total.mjs</dt>
					<dd>Pin the function that adds up the prices.</dd>
					<dt>Fix the empty cart failure.</dt>
					<dd>
						Ask the model to change only <code>total.mjs</code> and rerun
						the tests. Click the edited file to see the diff.
					</dd>
					<dt>/undo</dt>
					<dd>Watch the original line return in the pinned file.</dd>
				</dl>
				<p>
					No API key? The <a
						href={doc_path('examples') + '#watch-a-file-change'}
					>
						offline tour
					</a>
					uses a separate greeting example in a temporary folder.
				</p>
			</div>
		</section>
		<section>
			{@render entry('Add your own slash command')}
			<div>
				<p>
					Describe the command you want in chat. For example, try
					asking for a <a
						href={doc_path('custom-extensions') +
							'#write-a-custom-extension'}
					>
						personal extension
					</a> you can use across projects:
				</p>
				<blockquote
					class="my-5 border-l-2 border-primary pl-5 font-mono text-base text-foreground"
				>
					“Build a personal extension that adds /review to all my
					projects. Show uncommitted changes one file at a time.
					Remember what I’ve reviewed on each branch and turn my notes
					into a draft I can edit before sending.”
				</blockquote>
				<p>
					Extensions run with your permissions, so review the code
					before loading it. Run <code>/reload</code>, check
					<code>/extensions</code> for errors, then try
					<code>/review</code>. Ask for changes in the same
					conversation.
				</p>
			</div>
		</section>
		<section>
			{@render entry('Svelte + harness')}
			<div>
				<p>
					I wanted to see how far I could push Svelte in a terminal. A
					coding agent gave me a good excuse to find out.
				</p>
				<p class="flex flex-wrap gap-x-6 gap-y-2">
					<a href={resolve('/about')}>{chrome_copy.about}</a><a
						href={`${site.repository}/issues`}
					>
						Issues on GitHub
					</a>
				</p>
			</div>
		</section>
	</div>
</main>
