<script lang="ts">
	import Badge from '#lib/components/ui/badge/badge.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import Kbd from '#lib/components/ui/kbd/kbd.svelte';
	import {
		parse_trace_route,
		pause_text,
		resume_text,
		trace_hash,
		trace_live_text,
		trace_paused_text,
	} from '@svarness/presentation';
	import { onMount } from 'svelte';
	import { typing_in_field } from '../client/browser.ts';
	import Reports from '../client/observability/page.svelte';
	import TracePage from '../client/trace/page.svelte';

	let hash = $state(location.hash);
	let revision = $state(0);
	let paused = $state(false);
	let connected = $state(false);
	let now = $state(Date.now());
	const route = $derived(parse_trace_route(hash));

	onMount(() => {
		const stream = new EventSource('/events');
		stream.onmessage = () => {
			connected = true;

			if (!paused) {
				now = Date.now();
				revision++;
			}
		};

		stream.onerror = () => {
			connected = false;
		};

		const clock = setInterval(() => {
			if (connected && !paused && route) now = Date.now();
		}, 1000);

		return () => {
			clearInterval(clock);
			stream.close();
		};
	});

	function toggle() {
		paused = !paused;

		if (!paused) {
			now = Date.now();
			revision++;
		}
	}

	function shortcut(event: KeyboardEvent) {
		if (event.key !== 'p' || typing_in_field(event)) return;
		toggle();
	}
</script>

<svelte:head><title>Observability · svarness</title></svelte:head>
<svelte:window
	onhashchange={() => (hash = location.hash)}
	onkeydown={shortcut}
/>
<div class="dashboard">
	<header class="status">
		<strong class="brand">svarness</strong>
		<Button
			variant="ghost"
			href="#/observability"
			aria-current={!route ? 'page' : undefined}
		>
			Observability
		</Button>
		<Button
			variant="ghost"
			href={trace_hash({})}
			aria-current={route && !route.session ? 'page' : undefined}
		>
			Current session
		</Button>
		<span class="spacer"></span>
		<Badge
			role="status"
			variant={connected && !paused ? 'success' : 'warning'}
		>
			{#if !connected}Reconnecting…{:else}{paused
					? trace_paused_text
					: trace_live_text}{/if}
		</Badge>
		<Button
			onclick={toggle}
			aria-keyshortcuts="p"
			aria-pressed={paused}
		>
			{paused ? resume_text : pause_text}
			<Kbd>p</Kbd>
		</Button>
	</header>
	{#if route}
		{#key route.session}<TracePage
				{route}
				{now}
				{revision}
				{paused}
			/>{/key}
	{:else}
		<Reports {hash} {revision} />
	{/if}
</div>
