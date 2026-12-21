import { WireEmitter, type NodeKind } from '@mdsvex/parse';
import { kind_to_string } from '@mdsvex/parse/utils';

const mustache = 4;

export class MarkdownEmitter extends WireEmitter {
	literal?: ReadonlySet<string>;
	#source = '';
	#starts = new Map<number, number>();
	#ends = new Map<number, number>();

	override set_source(source: string) {
		this.#source = source;
		super.set_source(source);
	}

	override open(
		id: number,
		kind: NodeKind,
		start: number,
		parent: number,
		extra: number,
		pending: boolean,
	) {
		if (
			kind === mustache ||
			this.literal?.has(kind_to_string(kind))
		) {
			// Block offsets omit leading indentation; keep it for top-level source.
			const line =
				this.literal && parent === 0
					? this.#source.lastIndexOf('\n', start - 1) + 1
					: start;

			this.#starts.set(
				id,
				this.#source.slice(line, start).trim() ? start : line,
			);
		}

		super.open(id, kind, start, parent, extra, pending);
	}

	override close(id: number, end: number) {
		if (this.#starts.has(id)) this.#ends.set(id, end);
		super.close(id, end);
	}

	override flush() {
		const batch = super.flush();

		if (!this.#ends.size) return batch;
		const out: unknown[][] = [];

		for (const op of batch) {
			const id = op[1] as number;

			if (op[0] === 'C' && this.#ends.has(id)) {
				const text = this.#source.slice(
					this.#starts.get(id),
					this.#ends.get(id),
				);

				// A literal container replaces its parsed children, including nested directives.
				if (this.literal) out.push(['X', id]);
				out.push([
					'T',
					id,
					this.literal ? text.replace(/\n$/, '') : text,
				]);
				this.#starts.delete(id);
				this.#ends.delete(id);
			}

			out.push(op);
		}

		return out;
	}

	override reset() {
		this.#starts.clear();
		this.#ends.clear();
		this.#source = '';
		super.reset();
	}
}
