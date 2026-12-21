<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import DocPager from '#lib/components/docs/pager.svelte';
	import DocSidebar from '#lib/components/docs/sidebar.svelte';
	import SourceFiles from '#lib/components/docs/source-files.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import { group_docs } from '#lib/docs/groups.ts';
	import { highlight_search } from '#lib/docs/highlight.ts';
	import {
		doc_file,
		doc_path,
		find_parameter,
	} from '#lib/docs/links.ts';
	import { doc_commands, docs_copy } from '#lib/messaging.ts';
	import { doc_card } from '#lib/og/cards.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import { site } from '#lib/site.ts';
	import { doc_data } from '#lib/structured-data.ts';
	import {
		afterNavigate,
		beforeNavigate,
		goto,
	} from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { mount, unmount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const path = $derived(doc_path(data.doc.slug));
	const markdown = $derived(`${path}.md`);
	const has_outline = $derived(data.headings.length > 1);

	const group = $derived(
		data.groups.find((area) =>
			group_docs(area).some((doc) => doc.slug === data.doc.slug),
		),
	);

	const source = $derived(
		`${site.repository}/blob/main/${doc_file(data.doc.slug)}`,
	);

	const panel_layout =
		'top-[calc(var(--header-height)+1.5rem)] max-h-[calc(100dvh-var(--header-height)-3rem)] self-start overflow-y-auto p-1 [scrollbar-width:thin]';

	let open = $state<'docs' | 'outline' | null>(null);

	beforeNavigate(() => (open = null));

	afterNavigate(follow_moved_section);

	function follow_moved_section() {
		const target = data.moved?.get(location.hash.slice(1));

		if (!target) return;
		const url = new URL(target, location.origin);

		url.search = location.search;
		void goto(url, { replaceState: true });
	}

	function fold_sources(article: HTMLElement) {
		if (page.url.searchParams.has(find_parameter)) return;

		const restore: (() => void)[] = [];

		for (const paragraph of article.querySelectorAll<HTMLParagraphElement>(
			':scope > p',
		)) {
			if (
				!/^Sources?:/.test(paragraph.textContent.trimStart()) ||
				!paragraph.querySelector('a')
			)
				continue;

			const target = document.createElement('div');
			paragraph.replaceWith(target);

			const accordion = mount(SourceFiles, {
				target,
				props: { paragraph },
			});

			restore.push(() => {
				target.replaceWith(paragraph);
				void unmount(accordion);
			});
		}

		return () => {
			for (const reset of restore) reset();
		};
	}

	function show_commands(article: HTMLElement) {
		const manager = package_manager.current;
		const changed: [Text, string][] = [];

		for (const element of article.querySelectorAll('h2, code')) {
			const original = element.textContent;

			if (doc_commands(original, manager) === original) continue;

			const texts = document.createTreeWalker(
				element,
				NodeFilter.SHOW_TEXT,
			);

			for (
				let node = texts.nextNode();
				node;
				node = texts.nextNode()
			) {
				if (!(node instanceof Text)) continue;
				const shown = doc_commands(node.data, manager);

				if (shown === node.data) continue;
				changed.push([node, node.data]);
				node.data = shown;
			}
		}

		return () => {
			for (const [node, original] of changed) node.data = original;
		};
	}

	function show_found(article: Element) {
		const { hash } = page.url;

		return highlight_search(
			article,
			page.url.searchParams.get(find_parameter) ?? '',
			decodeURIComponent(hash.slice(1)),
		);
	}
</script>

<svelte:window onhashchange={follow_moved_section} />

<Seo
	title={data.doc.title}
	description={data.doc.description}
	{path}
	{markdown}
	card={doc_card(data.doc)}
	data={doc_data(data.doc)}
/>

<div
	class="grid grid-cols-1 gap-x-[clamp(2rem,3.5vw,3rem)] gap-y-5 min-[52rem]:grid-cols-[14rem_minmax(0,1fr)] min-[72rem]:grid-cols-[14rem_minmax(0,1fr)_13rem]"
>
	<div
		class={[
			'flex justify-between min-[72rem]:hidden',
			!has_outline && 'min-[52rem]:hidden',
		]}
	>
		{#each ['docs', 'outline'] as const as panel (panel)}
			{#if panel === 'docs' || has_outline}
				<Button
					variant="ghost"
					class="group h-auto gap-2 rounded-none border-b border-border px-0 py-3 text-[0.8125rem] font-normal leading-[normal] text-foreground hover:bg-transparent hover:text-primary aria-expanded:text-primary min-[52rem]:aria-[controls=docs]:hidden"
					type="button"
					aria-expanded={open === panel}
					aria-controls={panel}
					onclick={() => (open = open === panel ? null : panel)}
				>
					{panel === 'docs'
						? docs_copy.open_menu
						: docs_copy.on_this_page}
					<span class="text-primary group-aria-expanded:rotate-180">
						<Icon name="disclose" size={16} />
					</span>
				</Button>
			{/if}
		{/each}
	</div>
	<aside
		id="docs"
		class={[
			panel_layout,
			'min-[52rem]:sticky min-[52rem]:max-[72rem]:row-[1/span_3]',
			open !== 'docs' && 'max-[52rem]:hidden',
		]}
	>
		{#key data.doc.slug}
			<DocSidebar groups={data.groups} current={data.doc.slug} />
		{/key}
	</aside>
	{#if has_outline}
		<aside
			id="outline"
			class={[
				panel_layout,
				'min-[72rem]:sticky',
				open !== 'outline' && 'max-[72rem]:hidden',
			]}
		>
			{#key data.doc.slug}
				<DocOutline headings={data.headings} />
			{/key}
		</aside>
	{/if}
	<div
		class="min-w-0 max-w-measure min-[72rem]:col-start-2 min-[72rem]:row-start-1"
	>
		<p
			class="mb-4 flex flex-wrap gap-3 font-mono text-[0.8125rem]/[1.5] text-muted-foreground"
		>
			<a
				class="text-inherit hover:text-primary"
				href={resolve('/docs')}
			>
				{docs_copy.index}
			</a>
			{#if group}
				<span aria-hidden="true">/</span>
				<a
					class="text-inherit hover:text-primary"
					href={resolve('/docs') + '#' + group.id}
				>
					{group.title}
				</a>
			{/if}
		</p>
		{#key data.doc.slug}
			<article
				class="prose"
				{@attach fold_sources}
				{@attach show_commands}
				{@attach show_found}
			>
				<data.document />
			</article>
		{/key}
		<p
			class="mt-12 flex flex-wrap gap-6 border-t border-border pt-5 font-mono text-[0.8125rem]/[1.5] text-muted-foreground"
		>
			<a class="text-inherit hover:text-primary" href={source}>
				{docs_copy.source}
			</a>
			<a
				class="text-inherit hover:text-primary"
				href={markdown}
				data-sveltekit-reload
			>
				{docs_copy.markdown}
			</a>
		</p>
		<DocPager groups={data.groups} current={data.doc.slug} />
	</div>
</div>
