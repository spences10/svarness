<script lang="ts">
	import { set_primitives } from '@svarness/ui';
	import {
		pause_text,
		resume_text,
		trace_live_text,
		trace_paused_text,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import { set_app } from '../client/context.ts';
	import Reports from '../client/observability/page.svelte';
	import { web_primitives } from '../client/primitives/index.ts';
	import { trace_client } from '../client/trace/client.ts';
	import { parse_trace_route } from '../client/trace/model.ts';
	import TracePage from '../client/trace/page.svelte';

	let { reduced }: { reduced: boolean } = $props();
	let hash = $state(location.hash);
	let revision = $state(0);
	let paused = $state(false);
	let connected = $state(false);
	let now = $state(Date.now());
	const route = $derived(parse_trace_route(hash));

	set_primitives(web_primitives(() => reduced));

	set_app({
		dashboard: true,
		...trace_client,
		now: () => now,
		revision: () => revision,
		pulse: () => revision,
		usage: async () => {
			throw new Error('Usage is not a dashboard route.');
		},
	});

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
		if (
			event.key !== 'p' ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey ||
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLSelectElement ||
			event.target instanceof HTMLTextAreaElement
		)
			return;
		toggle();
	}
</script>

<svelte:head><title>Observability · svarness</title></svelte:head>
<svelte:window
	onhashchange={() => (hash = location.hash)}
	onkeydown={shortcut}
/>
<div class="app dashboard">
	<header class="status">
		<strong class="brand">svarness</strong>
		<a
			href="#/observability"
			aria-current={!route ? 'page' : undefined}>Observability</a
		>
		<a
			href="#/session"
			aria-current={route && !route.session ? 'page' : undefined}
			>Current session</a
		>
		<span class="spacer"></span>
		{#if !connected}<span class="warning" role="status"
				>Reconnecting…</span
			>
		{:else}<span class={paused ? 'warning' : 'success'} role="status"
				>● {paused ? trace_paused_text : trace_live_text}</span
			>{/if}
		<button
			type="button"
			onclick={toggle}
			aria-keyshortcuts="p"
			aria-pressed={paused}
			>{paused ? resume_text : pause_text} <kbd>p</kbd></button
		>
	</header>
	{#if route}
		{#key route.session}<TracePage {route} name="" {paused} />{/key}
	{:else}
		<Reports {hash} {revision} />
	{/if}
</div>
