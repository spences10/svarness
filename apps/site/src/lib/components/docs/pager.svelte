<script lang="ts">
	import { group_docs } from '#lib/docs/groups.ts';
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocGroup } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import Icon from '../icon.svelte';

	let {
		groups,
		current,
	}: { groups: readonly DocGroup[]; current: string } = $props();

	const docs = $derived(groups.flatMap(group_docs));

	const position = $derived(
		docs.findIndex((doc) => doc.slug === current),
	);

	const previous = $derived(docs[position - 1]);
	const next = $derived(docs[position + 1]);

	const link =
		'rounded-lg border border-border px-4 py-3.5 font-semibold leading-[1.4] text-heading no-underline hover:border-primary hover:bg-card';

	const label =
		'mb-1.5 flex items-center gap-2 font-mono text-[0.8125rem] font-normal leading-[normal] text-primary';
</script>

<nav
	class="mt-6 grid grid-cols-1 gap-3 min-[30rem]:grid-cols-2"
	aria-label={docs_copy.adjacent}
>
	{#if previous}
		<a class={link} href={doc_path(previous.slug)} rel="prev">
			<span class={label}>
				<Icon name="previous" size={15} />
				{docs_copy.previous}
			</span>
			{previous.title}
		</a>
	{/if}
	{#if next}
		<a
			class={[link, 'text-right min-[30rem]:col-start-2']}
			href={doc_path(next.slug)}
			rel="next"
		>
			<span class={[label, 'justify-end']}>
				{docs_copy.next}
				<Icon name="next" size={15} />
			</span>
			{next.title}
		</a>
	{/if}
</nav>
