<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy as copy } from '#lib/messaging.ts';
	import Icon from '../icon.svelte';
	import InstallLine from './install-line.svelte';
	import PackageManagerPicker from './package-manager-picker.svelte';

	let { node }: { node: string } = $props();
</script>

{#snippet choice(title: string, note: string, args = '')}
	<div class="px-(--inset) pt-[1.35rem] max-[30rem]:pt-4.5">
		<h2 class="text-lg leading-[1.3] font-bold">{title}</h2>
		<p
			class="mt-1 mb-2.5 text-secondary-foreground max-[30rem]:text-[0.9375rem]"
		>
			{note}
		</p>
		<InstallLine {args} />
	</div>
{/snippet}

<div
	class="relative rounded-[1.25rem] border border-input/65 bg-launcher shadow-launcher [--inset:clamp(1rem,2vw,1.75rem)] max-[30rem]:[--inset:0.875rem]"
>
	<div
		aria-hidden="true"
		class="absolute inset-x-[max(-2rem,-3vw)] -inset-y-12 -z-10 bg-dot-grid bg-size-[14px_14px] bg-center opacity-50 mask-y-from-82% max-[30rem]:hidden"
	></div>
	<div
		class="flex flex-wrap items-center justify-between gap-2.5 border-b border-border px-(--inset) py-3 font-mono text-sm leading-[normal] font-semibold max-[30rem]:text-[0.8125rem]"
	>
		<span
			class="flex items-center gap-2.5 [&_svg]:text-link max-[22rem]:[&_svg]:hidden"
			><Icon name="terminal" size={21} /> Run locally</span
		>
		<PackageManagerPicker />
	</div>
	{@render choice(copy.demo, copy.demo_note, '--demo')}
	{@render choice(copy.run, copy.run_note)}
	<div
		class="px-(--inset) py-5 font-mono text-[0.8125rem] leading-normal text-secondary-foreground max-[30rem]:py-4"
	>
		Requires <a
			class="text-inherit hover:text-link"
			href={doc_path('getting-started')}>Node.js {node} or later</a
		>
	</div>
</div>
