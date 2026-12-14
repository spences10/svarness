<script lang="ts">
	import type {
		DashboardContext,
		SessionTrace,
		TraceSpanDetail,
	} from '@svarness/domain';
	import {
		TraceExplorer,
		failures_only_text,
		live_trace,
		next_failure_text,
		no_failed_spans_text,
		no_trace_matches,
		session_tabs,
		span_not_found_text,
		trace_activity,
		trace_capped_text,
		trace_empty_text,
		trace_hash,
		trace_kinds,
		trace_orders,
		trace_search_text,
		trace_unavailable_text,
		type SessionTab,
	} from '@svarness/presentation';
	import { untrack } from 'svelte';
	import ListControls from '../primitives/list-controls.svelte';
	import SessionContext from '../primitives/session-context.svelte';
	import SessionHeading from '../primitives/session-heading.svelte';
	import Sheet from '../primitives/sheet.svelte';
	import StatTiles from '../primitives/stat-tiles.svelte';
	import Tabs from '../primitives/tabs.svelte';
	import TurnChart from '../primitives/turn-chart.svelte';
	import { trace_client } from './client.ts';
	import TraceDetail from './detail.svelte';
	import type { TraceRoute } from './model.ts';
	import Records from './records.svelte';
	import TraceTimeline from './timeline.svelte';

	let {
		route,
		now,
		revision,
		paused,
	}: {
		route: TraceRoute;
		now: number;
		revision: number;
		paused: boolean;
	} = $props();

	const tab = $derived(route.tab ?? 'trace');
	const session = $derived(route.session);
	const refresh_ms = 400;
	let trace = $state.raw<SessionTrace>();
	let detail = $state.raw<TraceSpanDetail>();
	let failed = $state(false);
	let missing = $state(false);
	let info = $state.raw<DashboardContext>();

	const display = $derived.by(() => {
		if (!trace?.active_turn) return trace;

		return live_trace(
			trace,
			paused || failed ? untrack(() => now) : now,
		);
	});

	const view = new TraceExplorer(() => display?.prompts ?? [], {
		newest_first: true,
	});

	const activity = $derived(display && trace_activity(display));

	const items = $derived.by(() => {
		const counts = {
			turns: activity?.turns.length,
			tools: activity?.tools.length,
			events: trace?.events.length,
			context: activity?.requests.length,
			trace: undefined,
		};

		return session_tabs.map((id) => ({
			id,
			label: id[0].toUpperCase() + id.slice(1),
			count: counts[id],
		}));
	});

	// Keep the refresh deadline across pushes, even while the model streams.
	$effect(() => {
		const frozen = paused;

		if (frozen && untrack(() => trace)) return;
		let stopped = false;
		let dirty = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		async function refresh() {
			dirty = false;

			try {
				const value = await trace_client.trace(session);

				if (stopped) return;
				const data = await trace_client.info(value.session_id);

				if (stopped) return;
				info = data ?? undefined;
				trace = value;
				failed = false;
			} catch {
				if (stopped) return;
				failed = true;
			}

			timer = dirty ? setTimeout(refresh, refresh_ms) : undefined;
		}

		timer = setTimeout(refresh, 0);
		$effect(() => {
			if (frozen) return;
			void revision;
			dirty = true;
			timer ??= setTimeout(refresh, refresh_ms);
		});

		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	});

	// Fetch one payload only when selected. A running call can acquire its result.
	$effect(() => {
		const id = route.span;
		const source = trace?.session_id;

		if (id === undefined || !source) {
			detail = undefined;
			missing = false;

			return;
		}

		let cancelled = false;
		trace_client.trace_span(source, id).then(
			(value) => {
				if (cancelled) return;
				detail = value;
				missing = false;
			},
			() => {
				if (cancelled) return;
				detail = undefined;
				missing = true;
			},
		);

		return () => {
			cancelled = true;
		};
	});

	function select(tab: SessionTab, span?: number) {
		location.hash = trace_hash({ session, tab, span });
	}

	function next() {
		const id = view.next_failure(route.span);

		if (id !== undefined) select('trace', id);
	}

	function key(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;

		if (
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLSelectElement
		)
			return;

		if (tab !== 'trace') return;

		if (event.key === 'n') next();

		if (route.span !== undefined) return;

		if (event.key === 'f') view.failures = !view.failures;
		else if (event.key === 'a') view.toggle_all(route.span);
	}

	const visible_runs = $derived(
		view.prompts.flatMap((prompt) => prompt.runs),
	);

	const can_jump = $derived(
		visible_runs.some((run) => run.spans.some((span) => span.failed)),
	);

	const any_open = $derived(
		visible_runs.some((run) => view.open(run, route.span)),
	);
</script>

<svelte:window onkeydown={key} />

<main class="trace-page">
	<SessionHeading
		{info}
		id={trace?.session_id}
		workspace={info?.workspace ?? trace?.workspace}
	/>
	{#if failed}<p class="danger">{trace_unavailable_text}</p>{/if}
	{#if trace && !trace.events.length}
		<p class="muted">{trace_empty_text}</p>
	{:else if trace && activity}
		{@const snapshot = trace}
		{#if trace.capped}<p class="warning">{trace_capped_text}</p>{/if}
		<StatTiles label="Session totals" stats={activity.stats} />
		{#if activity.turns.length}<TurnChart
				turns={activity.turns}
			/>{/if}
		<Tabs label="Session views" {items} value={tab} onchange={select}>
			{#snippet children(id)}
				{#if id === 'trace'}
					<div class="trace-controls">
						<ListControls
							placeholder={trace_search_text}
							bind:query={view.query}
							bind:order={view.order}
							bind:kind={view.kind}
							orders={trace_orders}
							kinds={trace_kinds}
							expanded={any_open}
							ontoggle={() => view.toggle_all(route.span)}
						/>
						<label
							><input
								type="checkbox"
								bind:checked={view.failures}
								aria-keyshortcuts="f"
							/>
							{failures_only_text} <kbd>f</kbd></label
						>
						<button
							type="button"
							onclick={next}
							disabled={!can_jump}
							aria-keyshortcuts="n"
							>{next_failure_text} <kbd>n</kbd></button
						>
						<span class={{ danger: snapshot.failures > 0 }}
							>{snapshot.failures} failed</span
						>
					</div>
					{#each view.prompts as prompt (prompt.ordinal)}
						<TraceTimeline
							{prompt}
							active_turn={snapshot.active_turn}
							{session}
							selected={route.span}
							{view}
						/>
					{:else}
						<p class="muted">
							{view.failures && !snapshot.failures
								? no_failed_spans_text
								: no_trace_matches}
						</p>
					{/each}
				{:else}
					{#if id === 'context'}<SessionContext {info} />{/if}
					<Records tab={id} {session} trace={snapshot} {activity} />
				{/if}
			{/snippet}
		</Tabs>
		{#if route.span !== undefined}
			<Sheet title="Span {route.span}" onclose={() => select(tab)}>
				{#if detail?.id === route.span && detail}
					<TraceDetail span={detail} />
				{:else if missing}
					<p class="danger">{span_not_found_text}</p>
				{:else}<p class="muted">Loading…</p>{/if}
			</Sheet>
		{/if}
	{:else if !failed}
		<p class="muted">Loading…</p>
	{/if}
</main>
