import type { SessionTrace, TraceSpan } from '@svarness/domain';
import {
	TraceExplorer,
	trace_kinds,
	trace_orders,
	type VisiblePrompt,
} from '@svarness/view';
import type { AppServices } from './services.ts';

export function current_trace(services?: AppServices) {
	try {
		return services?.trace?.(undefined);
	} catch {
		return undefined;
	}
}

type TraceLine = {
	prompt: VisiblePrompt;
	run: VisiblePrompt['runs'][number];
	key: string | number;
	open: boolean;
	span?: TraceSpan;
};

// The cursor follows an id, not the row number: finishing a parallel call
// can move it in either sort order. No cursor means follow the newest call.
export class TraceList {
	readonly #services: () => AppServices | undefined;
	constructor(services: () => AppServices | undefined) {
		this.#services = services;
	}
	frozen = $state.raw<SessionTrace>();
	trace = $derived.by(
		() => this.frozen ?? current_trace(this.#services()),
	);
	explorer = new TraceExplorer(() => this.trace?.prompts ?? []);
	selected = $state<string | number>();
	inspecting = $state<number>();
	searching = $state(false);
	help = $state(false);

	rows = $derived.by(() => {
		const rows: TraceLine[] = [];

		for (const prompt of this.explorer.prompts) {
			for (const run of prompt.runs) {
				const open = this.explorer.open(run, this.selected);
				rows.push({ prompt, run, open, key: run.turn_id });

				if (open)
					for (const span of run.spans)
						rows.push({ prompt, run, open, key: span.id, span });
			}
		}

		return rows;
	});

	index = $derived.by(() => {
		const at = this.rows.findIndex(
			(row) => row.key === this.selected,
		);

		if (at >= 0) return at;
		const last = this.rows.at(-1);

		if (!last?.span || this.explorer.order === 'time')
			return this.rows.length - 1;

		const newest = last.run.spans.reduce((a, b) =>
			a.started_at > b.started_at ? a : b,
		);

		return this.rows.findIndex((row) => row.key === newest.id);
	});
	current = $derived(this.rows[this.index]);

	// Keep the heading in view even for a single run longer than the screen.
	window(capacity: number) {
		const start = Math.max(
			0,
			Math.min(
				this.rows.length - capacity,
				this.index - Math.floor(capacity / 2),
			),
		);

		const visible = this.rows.slice(start, start + capacity);
		const first = visible[0];

		if (first?.span && start < this.index) {
			const { run, prompt, open } = first;
			visible[0] = { run, prompt, open, key: run.turn_id };
		}

		return visible;
	}

	move = (delta: number) => {
		if (this.searching || this.help) return;

		const index = Math.max(
			0,
			Math.min(this.rows.length - 1, this.index + delta),
		);

		this.selected = this.rows[index]?.key;
	};

	activate(row = this.current) {
		if (!row) return;
		this.selected = row.key;

		if (row.span) this.inspecting = row.span.id;
		else this.explorer.set_open(row.run, !row.open);
	}

	back = () => {
		if (this.help) this.help = false;
		else if (this.searching || this.explorer.query) {
			this.searching = false;
			this.explorer.query = '';
		} else return false;

		return true;
	};

	key(name: string, capacity: number) {
		const view = this.explorer;
		const row = this.current;

		if (name === 'up') this.move(-1);
		else if (name === 'down') this.move(1);
		else if (name === 'pageup') this.move(-capacity);
		else if (name === 'pagedown') this.move(capacity);
		else if (name === 'home') this.move(-this.rows.length);
		else if (name === 'end') this.selected = undefined;
		else if (name === 'return') this.activate();
		else if (name === 'left' && row) {
			this.selected = row.run.turn_id;

			if (!row.span) view.set_open(row.run, false);
		} else if (name === 'right' && row && !row.span) {
			if (row.open) this.move(1);
			else view.set_open(row.run, true);
		} else if (name === 'p')
			this.frozen = this.frozen ? undefined : this.trace;
		else if (name === 's')
			view.order =
				trace_orders[
					(trace_orders.indexOf(view.order) + 1) % trace_orders.length
				];
		else if (name === 't')
			view.kind =
				trace_kinds[
					(trace_kinds.indexOf(view.kind) + 1) % trace_kinds.length
				];
		else if (name === 'f') view.failures = !view.failures;
		else if (name === 'n')
			this.selected =
				view.next_failure(row?.span?.id) ?? this.selected;
		else if (name === 'a') {
			view.toggle_all(row?.span?.id);
			this.selected = row?.run.turn_id;
		} else if (name === '/') this.searching = true;
		else return false;

		return true;
	}
}
