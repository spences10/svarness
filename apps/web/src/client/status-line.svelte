<script lang="ts">
	import type { ContextMeter, Mode } from '@svarness/core';
	import { format_elapsed, meter_text } from '@svarness/view';
	import type { Phase } from '../wire';

	let {
		mode,
		phase,
		activity,
		run_started_at = null,
		now = Date.now(),
		error,
		notice,
		connected,
		route,
		meter = null,
		round_limit = null,
		ontoggle,
		onstop,
		onundo,
		oncontinue = () => {},
	}: {
		mode: Mode;
		phase: Phase;
		activity: string | null;
		// When the running turn was sent, and the page's clock (ticks each second).
		run_started_at?: number | null;
		now?: number;
		error: string | null;
		notice: string;
		connected: boolean;
		route: 'chat' | 'usage';
		// How full the context was at the last request.
		meter?: ContextMeter | null;
		// The turn waits at its tool round limit.
		round_limit?: number | null;
		ontoggle: () => void;
		oncontinue?: () => void;
		onstop: () => void;
		onundo: () => void;
	} = $props();

	const busy = $derived(phase !== 'idle');

	const label = $derived(
		{
			idle: 'Ready',
			replying: activity ? `Working · ${activity}` : 'Replying…',
			checking: 'Running check…',
			reverting: 'Undoing…',
		}[phase] +
			(run_started_at === null
				? ''
				: ` · ${format_elapsed(Math.max(0, now - run_started_at))}`),
	);
</script>

<header class="status">
	<strong class="brand">svarness</strong>
	<button
		type="button"
		class="mode"
		onclick={ontoggle}
		title="Toggle auto-apply / ask before each edit"
		>Mode: {mode === 'auto' ? 'auto-apply' : 'ask first'}</button
	>
	<span class="phase" class:busy
		>{connected ? label : 'Disconnected'}</span
	>
	{#if round_limit}<span class="warning"
			>Continue for another {round_limit} rounds?</span
		><button type="button" onclick={oncontinue}>Continue</button>{/if}
	{#if busy}<button type="button" class="stop" onclick={onstop}
			>Stop</button
		>{:else}<button type="button" onclick={onundo}>Undo</button>{/if}
	<span class="spacer"></span>
	{#if meter}<a
			class="meter"
			class:warning={meter.warn}
			href="#/usage"
			title="Context used at the last request, against the model's window. Usage shows what fills it."
			>{meter_text(meter)}</a
		>{/if}
	{#if notice}<span class="warning" role="status">{notice}</span>{/if}
	{#if error}<span class="danger" role="alert">{error}</span>{/if}
	{#if route === 'usage'}<a href="#/">Chat</a>{:else}<a href="#/usage"
			>Usage</a
		>{/if}
</header>
