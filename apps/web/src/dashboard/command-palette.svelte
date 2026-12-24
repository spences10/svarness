<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import * as Command from '#lib/components/ui/command/index.ts';
	import Kbd from '#lib/components/ui/kbd/kbd.svelte';
	import Activity from '@lucide/svelte/icons/activity';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Clock from '@lucide/svelte/icons/clock';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Search from '@lucide/svelte/icons/search';
	import { observability_ranges } from '@svarness/domain';
	import {
		observability_hash,
		observability_range_labels,
		observability_views,
		type ObservabilityLocation,
		pause_text,
		resume_text,
		trace_hash,
		type TraceRoute,
	} from '@svarness/presentation';
	import { session_views } from '../client/trace/views.ts';

	let {
		where,
		route,
		paused,
		ontoggle,
		actions,
	}: {
		where: ObservabilityLocation;
		route: TraceRoute | undefined;
		paused: boolean;
		ontoggle: () => void;
		actions: { label: string; key: string; run: () => void }[];
	} = $props();

	let open = $state(false);

	const modifier = /Mac|iPad|iPhone/.test(navigator.platform)
		? 'Cmd'
		: 'Ctrl';

	const links = $derived([
		...observability_views.map(({ id, label }) => ({
			label: `${label} report`,
			href: observability_hash({ ...where, view: id }),
			icon: ArrowRight,
		})),
		...(route?.session
			? [
					{
						label: 'Current session',
						href: trace_hash({}),
						icon: Activity,
					},
				]
			: []),
		...session_views.map(({ id, label }) => ({
			label: `${route?.session ? 'Session' : 'Current session'} ${label.toLowerCase()}`,
			href: trace_hash({ session: route?.session, tab: id }),
			icon: Activity,
		})),
		...(route
			? []
			: observability_ranges.map((range) => ({
					label: `Range: ${observability_range_labels[range]}`,
					href: observability_hash({ ...where, range }),
					icon: Clock,
				}))),
	]);

	function shortcut(event: KeyboardEvent) {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.altKey ||
			event.shiftKey ||
			!(event.ctrlKey || event.metaKey) ||
			event.key.toLowerCase() !== 'k'
		)
			return;

		event.preventDefault();
		open = !open;
	}

	function choose(run: () => void) {
		open = false;
		run();
	}
</script>

<svelte:window
	onkeydown={shortcut}
	onhashchange={() => (open = false)}
/>

<Button
	aria-label="Open command palette"
	title="Search dashboard commands"
	aria-haspopup="dialog"
	aria-keyshortcuts="Control+k Meta+k"
	onclick={() => (open = true)}
>
	<Search />
	<span class="max-md:hidden">Search or run</span>
	<Kbd>{modifier} K</Kbd>
</Button>

<Command.Dialog
	bind:open
	title="Command palette"
	description="Find a dashboard view or command"
	label="Dashboard commands"
	vimBindings={false}
	loop
>
	<Command.Input
		placeholder="Search views and commands"
		aria-label="Search views and commands"
	/>
	<Command.List aria-label="Results">
		<Command.Empty>No matching views or commands.</Command.Empty>
		{#each links as link (link.label)}
			<Command.Item
				value={link.label}
				onSelect={() => choose(() => (location.hash = link.href))}
			>
				<link.icon />
				{link.label}
			</Command.Item>
		{/each}
		{#each actions as action (action.key)}
			<Command.Item
				value={action.label}
				onSelect={() => choose(action.run)}
			>
				<Activity />
				{action.label}
				<Kbd class="ms-auto">{action.key}</Kbd>
			</Command.Item>
		{/each}
		{const updates = $derived(
			`${paused ? resume_text : pause_text} live updates`,
		)}
		<Command.Item value={updates} onSelect={() => choose(ontoggle)}>
			{#if paused}<Play />{:else}<Pause />{/if}
			{updates}
			<Kbd class="ms-auto">p</Kbd>
		</Command.Item>
	</Command.List>
	<div
		class="border-t border-input px-4 py-3 text-xs text-muted-foreground"
	>
		Use arrow keys to navigate and Enter to select.
	</div>
</Command.Dialog>
