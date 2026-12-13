<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import Icon from '#lib/components/icon.svelte';
	import QuickStart from '#lib/components/landing/quick-start.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy, product } from '#lib/messaging.ts';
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
						<span class="text-primary"
							>{product.name.slice(0, 2)}</span
						>{product.name.slice(2)}
					</span>
				</h1>
				<a
					href={resolve('/changelog')}
					class="inline-flex items-center gap-1.5 font-mono text-sm text-muted-foreground no-underline hover:text-link hover:underline"
					><Icon name="tag" size={15} />v{data.version}</a
				>
			</div>
			<p
				class="mt-5 font-mono text-[clamp(1rem,1.7vw,1.375rem)] leading-relaxed text-(--syntax-keyword) [font-style:var(--syntax-comment-style)]"
			>
				<span aria-hidden="true" class="me-[1ch]">//</span
				>{landing_copy.headline}
			</p>
			<p
				class="mt-3 max-w-[50ch] text-[clamp(1.0625rem,1.5vw,1.25rem)] leading-normal text-secondary-foreground"
			>
				{product.summary}
			</p>
			<a
				class="mt-4 inline-block font-mono text-sm"
				href={doc_path('getting-started')}>Getting started</a
			>
		</div>
		<QuickStart node={data.minimum_node} />
	</section>

	<LiveReel home />

	<div
		class="mx-auto max-w-[68rem] divide-y py-5 text-[1.0625rem] leading-relaxed text-secondary-foreground [&_h2]:text-foreground [&_code]:text-code [&_section]:grid [&_section]:gap-x-12 [&_section]:gap-y-4 [&_section]:py-[clamp(2rem,4vw,3.5rem)] md:[&_section]:grid-cols-[1fr_2fr] [&_p+p]:mt-4"
	>
		<section>
			{@render entry('Try the edit yourself')}
			<div>
				<p>
					Start the <a
						href={doc_path('getting-started') +
							'#try-the-offline-demo'}>offline tour</a
					>. The model is scripted, but it edits real files in a
					temporary folder. Type these in svarness, one at a time.
				</p>
				<dl
					class="my-6 grid items-baseline gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr] sm:gap-y-4 [&_dt]:font-mono [&_dt]:text-base [&_dt]:text-code [&_dd]:max-sm:mb-3"
				>
					<dt>/watch file greet.ts</dt>
					<dd>
						Pin the file. The function takes a name but ignores it.
					</dd>
					<dt>fix the greeting</dt>
					<dd>
						Watch the return value change. Click the edited file in
						the reply to open the diff.
					</dd>
					<dt>/undo</dt>
					<dd>The original line comes back in the pinned file.</dd>
				</dl>
				<p>
					For a live project, start without <code>--demo</code>. Use
					<a href={doc_path('providers')}><code>/login</code></a>
					to connect a provider and <code>/model</code> to choose a
					model.
					<a href={doc_path('examples') + '#fix-a-failing-test'}
						>Try it on a failing test</a
					>.
				</p>
			</div>
		</section>
		<section>
			{@render entry('What can a reply do?')}
			<div>
				<p>
					Try <code>make a view</code> in the tour. A read-only script
					counts the lines in each file. A small Svelte template turns
					those numbers into a
					<a href={doc_path('views')}>chart in the terminal</a>.
				</p>
				<p>
					A <a href={doc_path('widgets')}>widget</a> keeps updating
					after the reply ends. Pin Git status, for example, and you
					can see which files change while a
					<a href={doc_path('agents')}>background agent</a> works.
				</p>
				<p>
					You can also <a href={doc_path('custom-extensions')}
						>write a TypeScript extension</a
					> to add a tool, change the colours or ask before a shell command
					runs.
				</p>
			</div>
		</section>
		<section>
			{@render entry('A second screen, if you want it')}
			<div>
				<p>
					Type <code>/web</code> for a local browser tab with the same session.
					It’s handy for a wide diff or a closer look at a tool call. Close
					the tab and carry on in the terminal.
				</p>
				<p><a href={resolve('/browser')}>See the browser twin</a></p>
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
					<a href={resolve('/about')}>Why I built svarness</a><a
						href={`${site.repository}/issues`}>Issues on GitHub</a
					>
				</p>
			</div>
		</section>
	</div>
</main>
