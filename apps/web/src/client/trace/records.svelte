<script lang="ts">
	import type { SessionTrace, TraceSpan } from '@svarness/domain';
	import {
		clock_text,
		duration_text,
		money,
		plain_log,
		span_time_text,
		trace_hash,
		type SessionTab,
		type TraceActivity,
	} from '@svarness/presentation';
	import { fetch_json } from '../browser.ts';
	import ActivityTable from '../primitives/activity-table.svelte';
	import ContextParts from '../primitives/context-parts.svelte';
	import EventDrawer from '../primitives/event/drawer.svelte';
	import { trace_client } from './client.ts';

	let {
		tab,
		session,
		trace,
		activity,
	}: {
		tab: SessionTab;
		session?: string;
		trace: SessionTrace;
		activity: TraceActivity;
	} = $props();

	const last_request = $derived(activity.requests.at(-1)?.span.id);

	const context = $derived.by(() => {
		if (session || tab !== 'context') return;
		void last_request;

		return trace_client.context();
	});

	const link = (span: number) => trace_hash({ session, span, tab });

	const time = (value: number) => ({
		value,
		text: clock_text(value),
	});

	const cost = (value: number) => ({ value, text: money(value) });

	const count = (value: number | null) => ({
		value: value ?? -1,
		text: value?.toLocaleString() ?? '–',
	});

	let selected = $state<{ session: string; id: number }>();

	const source = $derived(trace.session_id);
	const watermark = $derived(trace.last_event);

	async function search_events(query: string, signal: AbortSignal) {
		const session = source;
		void watermark;
		await new Promise((done) => setTimeout(done, 200));
		signal.throwIfAborted();

		return new Set(
			await fetch_json<number[]>(
				'/api/events/search',
				'Event search failed.',
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ session, query }),
					signal,
				},
			),
		);
	}

	function status(span: TraceSpan) {
		if (span.interrupted) return { value: 'interrupted' };

		if (span.failed) return { value: 'failed', danger: true };

		return { value: span.ended_at === null ? 'running' : 'ok' };
	}
</script>

{#if tab === 'turns'}
	<ActivityTable
		label="turns"
		headings={[
			'Turn',
			'Started',
			'Duration',
			'Requests',
			'Direct calls',
			'Nested calls',
			'In',
			'Out',
			'Cost',
			'Failures',
			'State',
		]}
		initial={1}
		rows={activity.turns.map(
			({ label, run, interrupted, unfinished, running }) => {
				const ms = run.ended_at - run.started_at;
				const first = run.spans.find((s) => s.failed) ?? run.spans[0];
				const state = [
					run.reverted,
					interrupted && 'interrupted',
					running && 'running',
					!running && unfinished && 'open',
				]
					.filter(Boolean)
					.join(' · ');
				return {
					id: run.turn_id,
					failed: run.failures > 0,
					cells: [
						{ value: label, href: first && link(first.id) },
						time(run.started_at),
						{ value: ms, text: duration_text(ms) },
						{ value: run.requests },
						{ value: run.tools },
						{ value: run.nested_tools },
						count(run.input_tokens),
						count(run.output_tokens),
						cost(run.cost_usd),
						{ value: run.failures, danger: run.failures > 0 },
						{ value: state || '–' },
					],
				};
			},
		)}
	/>
{:else if tab === 'tools'}
	<ActivityTable
		label="tool calls"
		category="tools"
		headings={[
			'Started',
			'Turn',
			'Tool',
			'Scope',
			'Duration',
			'Status',
			'Exit',
			'Error',
		]}
		rows={activity.tools.map(({ label, span }) => ({
			id: span.id,
			category: span.name,
			failed: span.failed,
			cells: [
				time(span.started_at),
				{ value: label },
				{ value: span.name, href: link(span.id) },
				{ value: span.tool_scope ?? '–' },
				{
					value: span.duration_ms ?? -1,
					text: span_time_text(span.duration_ms),
				},
				status(span),
				{ value: span.exit_code ?? '–' },
				{
					value: plain_log(span.error_text ?? ''),
					danger: span.failed,
				},
			],
		}))}
	/>
{:else if tab === 'events'}
	<ActivityTable
		label="events"
		search={search_events}
		category="event types"
		headings={['ID', 'Recorded', 'Prompt', 'Type', 'Name', 'Failure']}
		rows={trace.events.map((event) => ({
			id: event.id,
			category: event.type,
			failed: event.failed,
			cells: [
				{
					value: event.id,
					text: `JSON #${event.id}`,
					inspect: () =>
						(selected = { session: source, id: event.id }),
				},
				time(event.ts),
				{ value: event.ordinal + 1 },
				{ value: event.type },
				{
					value: event.name,
					href: event.type === 'revert' ? undefined : link(event.id),
				},
				{
					value: event.failed ? 'failed' : '–',
					danger: event.failed,
				},
			],
		}))}
	/>
	{#if selected && selected.session === source}
		<EventDrawer
			session={source}
			id={selected.id}
			onclose={() => (selected = undefined)}
		/>
	{/if}
{:else if tab === 'context'}
	{#if context}
		{#await context then data}
			{#if data}<ContextParts context={data} />{/if}
		{:catch}
			Context breakdown unavailable.
		{/await}
	{/if}
	<ActivityTable
		label="model requests"
		category="models"
		headings={[
			'Started',
			'Turn',
			'Model',
			'Input',
			'Cache read',
			'Cache write',
			'Output',
			'Cost',
			'Status',
		]}
		rows={activity.requests.map(({ label, span }) => ({
			id: span.id,
			category: span.name,
			failed: span.failed,
			cells: [
				time(span.started_at),
				{ value: label },
				{ value: span.name, href: link(span.id) },
				count(span.input_tokens),
				count(span.cache_read_tokens),
				count(span.cache_write_tokens),
				count(span.output_tokens),
				cost(span.cost_usd ?? 0),
				status(span),
			],
		}))}
	/>
{/if}
