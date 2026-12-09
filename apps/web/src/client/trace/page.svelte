<script lang="ts">
	import type { SessionTrace, TraceSpanDetail } from '@svarness/core';
	import {
		failures_only_text,
		next_failure_text,
		no_failed_spans_text,
		pause_text,
		resume_text,
		span_not_found_text,
		trace_capped_text,
		trace_empty_text,
		trace_hash,
		trace_live_text,
		trace_paused_text,
		trace_title_text,
		trace_unavailable_text,
	} from '@svarness/view';
	import { untrack } from 'svelte';
	import { get_app } from '../context.ts';
	import TraceDetail from './detail.svelte';
	import TraceTimeline from './timeline.svelte';
	import { failure_after, type TraceRoute } from './model.ts';

	let { route }: { route: TraceRoute } = $props();

	const app = get_app();

	// Refreshes after the conversation changes go no faster than this.
	const debounce_ms = 400;

	let trace = $state.raw<SessionTrace>();
	let detail = $state.raw<TraceSpanDetail>();
	let failed = $state(false);
	let missing = $state(false);
	let paused = $state(false);
	let failures_only = $state(false);
	let loaded: string | undefined | null = null;

	function load(session: string | undefined) {
		loaded = session;
		app.trace?.(session).then(
			(value) => {
				if (loaded === session) trace = value;
				failed = false;
			},
			() => (failed = true),
		);
	}

	// The terminal pushes each change of the conversation over /events; the
	// page re-reads the log when one arrives, not on a timer. A paused page
	// reads nothing, so what is on screen stays put.
	$effect(() => {
		const session = route.session;
		app.pulse?.();

		if (paused) return;

		const wait = untrack(() =>
			loaded === session ? debounce_ms : 0,
		);

		const timer = setTimeout(() => load(session), wait);

		return () => clearTimeout(timer);
	});

	// The selected span's record, read when it is chosen and again as the
	// trace changes while its call has not ended.
	$effect(() => {
		const id = route.span;
		const session = route.session;
		void trace;

		if (id === undefined) {
			detail = undefined;
			missing = false;

			return;
		}

		const current = untrack(() => detail);

		if (current?.id === id && current.ended_at !== null) return;

		app.trace_span?.(session, id).then(
			(value) => {
				if (route.span !== id) return;
				detail = value;
				missing = false;
			},
			() => {
				if (route.span !== id) return;
				detail = undefined;
				missing = true;
			},
		);
	});

	const go = (span: number | undefined) =>
		(location.hash = trace_hash({ session: route.session, span }));

	function next() {
		const id = trace && failure_after(trace, route.span);

		if (id !== undefined) go(id);
	}

	function key(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;

		if (event.key === 'f') failures_only = !failures_only;
		else if (event.key === 'n') next();
		else if (event.key === 'p') paused = !paused;
		else if (event.key === 'Escape' && route.span !== undefined)
			go(undefined);
	}

	const shown = $derived(
		trace?.prompts.filter(
			(prompt) =>
				!failures_only || prompt.runs.some((run) => run.failures > 0),
		) ?? [],
	);
</script>

<svelte:window onkeydown={key} />

<main class="trace-page">
	<h1>{trace_title_text}</h1>
	<div class="trace-controls">
		<label>
			<input
				type="checkbox"
				bind:checked={failures_only}
				aria-keyshortcuts="f"
			/>
			{failures_only_text} <kbd>f</kbd>
		</label>
		<button
			type="button"
			onclick={next}
			disabled={!trace?.failures}
			aria-keyshortcuts="n">{next_failure_text} <kbd>n</kbd></button
		>
		<button
			type="button"
			onclick={() => (paused = !paused)}
			aria-pressed={paused}
			aria-keyshortcuts="p"
			>{paused ? resume_text : pause_text} <kbd>p</kbd></button
		>
		<span class={paused ? 'warning' : 'muted'} role="status">
			{paused ? trace_paused_text : trace_live_text}
		</span>
		{#if trace}
			<span class="muted">
				{trace.failures} failed · session {trace.session_id.slice(
					0,
					8,
				)}
			</span>
		{/if}
	</div>
	{#if failed}<p class="danger">{trace_unavailable_text}</p>{/if}
	{#if trace && !trace.prompts.length}
		<p class="muted">{trace_empty_text}</p>
	{:else if trace}
		<div class="trace-body">
			<div class="trace-prompts">
				{#if trace.capped}<p class="muted">
						{trace_capped_text}
					</p>{/if}
				{#if failures_only && !shown.length}
					<p class="muted">{no_failed_spans_text}</p>
				{/if}
				{#each shown as prompt (prompt.ordinal)}
					<TraceTimeline
						{prompt}
						session={route.session}
						selected={route.span}
						{failures_only}
					/>
				{/each}
			</div>
			{#if detail}
				<TraceDetail span={detail} />
			{:else if missing}
				<p class="danger">{span_not_found_text}</p>
			{/if}
		</div>
	{:else if !failed}
		<p class="muted">Loading…</p>
	{/if}
</main>
