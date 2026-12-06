import { WireEmitter, type NodeKind } from '@mdsvex/parse';

// NodeKind is a const enum, so it has no runtime value to import.
const mustache = 4;

// The wire format drops the expression of a `{...}` node. Slice it out of the
// source when the node closes and send it as text so no consumer loses it.
export class MarkdownEmitter extends WireEmitter {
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
		if (kind === mustache) this.#starts.set(id, start);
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

				out.push(['T', id, text]);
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
