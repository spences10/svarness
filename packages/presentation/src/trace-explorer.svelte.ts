import type {
	TracePrompt,
	TraceRun,
	TraceSpan,
} from '@svarness/domain';
import { SvelteMap } from 'svelte/reactivity';
import { trace_run_status } from './trace-activity.ts';
import { failure_after } from './trace.ts';

export const trace_orders = ['time', 'duration', 'cost'] as const;

export const trace_kinds = [
	'all',
	'request',
	'tool',
	'check',
] as const;

// Keep a script's calls under it after sorting. A matching child remains
// visible on its own if the parent was filtered out or pruned.
function grouped_calls(spans: TraceSpan[]) {
	if (!spans.some((s) => s.parent_id !== undefined)) return spans;

	const children = Map.groupBy(spans, (s) => s.parent_id);
	const parents = new Set(children.get(undefined)?.map((s) => s.id));

	return spans.flatMap((span) => {
		if (span.parent_id !== undefined && parents.has(span.parent_id))
			return [];

		return [span, ...(children.get(span.id) ?? [])];
	});
}

// Filter only the children. Counts, run boundaries, and the time axis always
// describe the original run, even when the first or last child is hidden.
export class TraceExplorer {
	order = $state<(typeof trace_orders)[number]>('time');
	kind = $state<(typeof trace_kinds)[number]>('all');
	query = $state('');
	failures = $state(false);
	#folds = new SvelteMap<string, boolean>();
	#defaults = new SvelteMap<boolean, boolean>();
	readonly #newest_first: boolean;

	readonly source: () => readonly TracePrompt[];
	constructor(
		source: () => readonly TracePrompt[],
		{ newest_first = false } = {},
	) {
		this.source = source;
		this.#newest_first = newest_first;
	}

	get filtering() {
		return (
			this.failures || this.kind !== 'all' || !!this.query.trim()
		);
	}

	prompts = $derived.by(() => {
		const query = this.query.trim().toLowerCase();

		const match = (span: TraceSpan) => {
			if (this.failures && !span.failed) return false;

			if (this.kind !== 'all' && this.kind !== span.kind)
				return false;

			return (
				!query ||
				[span.name, span.kind, span.provider, span.error_text].some(
					(value) => value?.toLowerCase().includes(query),
				)
			);
		};

		const prompts = this.source().flatMap((prompt) => {
			const runs = prompt.runs.flatMap((run, index) => {
				const spans = run.spans.filter(match);

				if (!spans.length) return [];

				if (this.order === 'duration')
					spans.sort(
						(a, b) => (b.duration_ms ?? -1) - (a.duration_ms ?? -1),
					);

				if (this.order === 'cost')
					spans.sort(
						(a, b) => (b.cost_usd ?? -1) - (a.cost_usd ?? -1),
					);

				return [
					{
						...run,
						...trace_run_status(run),
						spans: grouped_calls(spans),
						number: index + 1,
					},
				];
			});

			if (!runs.length) return [];

			return [
				{
					ordinal: prompt.ordinal,
					runs,
					count: prompt.runs.length,
					from: Math.min(...prompt.runs.map((run) => run.started_at)),
					to: Math.max(...prompt.runs.map((run) => run.ended_at)),
				},
			];
		});

		// After a rewind, the newest run can belong to an earlier ordinal.
		if (this.#newest_first)
			prompts.sort(
				(a, b) =>
					b.runs.at(-1)!.started_at - a.runs.at(-1)!.started_at ||
					b.ordinal - a.ordinal,
			);

		return prompts;
	});

	// Searching reveals matches without losing the user's normal folds.
	#filtered = new SvelteMap<string, boolean>();

	get folds() {
		return this.filtering ? this.#filtered : this.#folds;
	}

	open(run: TraceRun, selected?: number | string) {
		return (
			this.folds.get(run.turn_id) ??
			this.#defaults.get(this.filtering) ??
			(this.filtering ||
				run.failures > 0 ||
				run.turn_id ===
					this.prompts.at(this.#newest_first ? 0 : -1)?.runs.at(-1)
						?.turn_id ||
				run.spans.some(
					(span) => span.id === selected || span.ended_at === null,
				))
		);
	}

	set_open(run: TraceRun, open: boolean) {
		this.folds.set(run.turn_id, open);
	}

	set_all(open: boolean) {
		// The browser keeps the user's choice for arriving runs. The
		// terminal follows new calls at the bottom, even after folding.
		if (this.#newest_first) {
			this.folds.clear();
			this.#defaults.set(this.filtering, open);

			return;
		}

		for (const prompt of this.prompts)
			for (const run of prompt.runs) this.set_open(run, open);
	}

	toggle_all(selected?: number) {
		const any_open = this.prompts.some((prompt) =>
			prompt.runs.some((run) => this.open(run, selected)),
		);

		this.set_all(!any_open);
	}

	next_failure(selected?: number) {
		const id = failure_after(this, selected);

		if (id !== undefined) {
			for (const prompt of this.prompts) {
				const run = prompt.runs.find((r) =>
					r.spans.some((s) => s.id === id),
				);

				if (run) this.set_open(run, true);
			}
		}

		return id;
	}
}

export type VisiblePrompt = TraceExplorer['prompts'][number];
