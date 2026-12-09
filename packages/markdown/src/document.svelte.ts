import { normalize_newlines, PFMParser } from '@mdsvex/parse';
import { MarkdownEmitter } from './emitter.ts';

export type MarkdownChild = string | MarkdownNode;

// One node of the document. Instances are stable: wire opcodes mutate them in place.
export class MarkdownNode {
	id: number;
	kind = $state('');
	extra = $state(0);
	attrs = $state<Record<string, unknown>>({});
	children = $state<MarkdownChild[]>([]);
	pending = $state(false);
	closed = $state(false);

	constructor(id: number, kind = '', extra = 0, pending = false) {
		this.id = id;
		this.kind = kind;
		this.extra = extra;
		this.pending = pending;
	}
}

export type PlainNode = {
	kind: string;
	extra: number;
	attrs: Record<string, unknown>;
	children: (string | PlainNode)[];
	pending: boolean;
	closed: boolean;
};

// A plain copy without ids, for comparing trees and for non-reactive consumers.
export function to_plain(node: MarkdownNode): PlainNode {
	return {
		kind: node.kind,
		extra: node.extra,
		attrs: $state.snapshot(node.attrs),
		children: node.children.map((c) =>
			typeof c === 'string' ? c : to_plain(c),
		),
		pending: node.pending,
		closed: node.closed,
	};
}

// Kinds that hold or are blocks, used when an unclosed html element is repaired.
const block_kinds = new Set([
	'paragraph',
	'heading',
	'code_fence',
	'block_quote',
	'list',
	'list_item',
	'thematic_break',
	'table',
	'line_break',
	'definition',
	'footnote_definition',
	'directive_leaf',
	'directive_container',
	'frontmatter',
]);

const block_parents = new Set(['root', 'block_quote', 'list_item']);

const no_paragraph = new Set([
	'html',
	'html_comment',
	'svelte_tag',
	'line_break',
	'soft_break',
	'hard_break',
]);

const is_block = (c: MarkdownChild) =>
	typeof c !== 'string' && block_kinds.has(c.kind);

function merge(items: MarkdownChild[]): MarkdownChild[] {
	const out: MarkdownChild[] = [];

	for (const item of items) {
		const last = out.length - 1;

		if (typeof item === 'string') {
			if (!item) continue;

			if (typeof out[last] === 'string') out[last] += item;
			else out.push(item);
		} else out.push(item);
	}

	return out;
}

const ends_in_high_surrogate = (s: string) =>
	/[\ud800-\udbff]$/.test(s);

export class MarkdownDocument {
	root = new MarkdownNode(0, 'root');
	finished = $state(false);

	#emitter = new MarkdownEmitter();
	#parser = new PFMParser(this.#emitter);
	#source = '';
	// Everything fed so far, including a held half of a surrogate pair.
	#fed = '';
	#held = '';
	#schema: string[] = [];
	#nodes = new Map<number, MarkdownNode>();
	#parents = new Map<number, MarkdownNode>();
	#synthetic = -1;

	constructor() {
		this.#parser.init();
		this.root.kind = 'root';
	}

	// Parse a complete document in one call.
	static parse(source: string) {
		const doc = new MarkdownDocument();
		doc.#load(source);

		return doc;
	}

	#load(source: string) {
		this.#fed = this.#source = source;
		this.#emitter.set_source(normalize_newlines(source));
		this.#parser.parse(source);
		this.#apply(this.#emitter.flush());
		this.finished = true;
	}

	// Follow text that grows: feed only the new suffix, or start over if the
	// text was replaced. `done` finishes the document; a complete text parses in one call.
	sync(text: string, done = false) {
		if (this.finished && (!done || text !== this.#fed)) this.reset();

		if (!this.#fed.length && done) return this.#load(text);

		if (text.length < this.#fed.length || !text.startsWith(this.#fed))
			this.reset();
		this.feed(text.slice(this.#fed.length));

		if (done) this.finish();
	}

	get blocks(): MarkdownNode[] {
		return this.root.children.filter(
			(c): c is MarkdownNode =>
				typeof c !== 'string' && c.kind !== 'line_break',
		);
	}

	// Add the next piece of streamed text.
	feed(delta: string) {
		if (this.finished) return;
		this.#fed += delta;
		let text = this.#held + delta;
		this.#held = '';

		// A chunk can end between the two halves of a surrogate pair.
		if (ends_in_high_surrogate(text)) {
			this.#held = text.slice(-1);
			text = text.slice(0, -1);
		}

		if (!text) return;
		this.#source += text;
		this.#emitter.set_source(normalize_newlines(this.#source));
		this.#parser.feed(text);
		this.#apply(this.#emitter.flush());
	}

	// End of input: close every open node.
	finish() {
		if (this.finished) return;
		this.finished = true;

		if (this.#held) {
			this.#source += this.#held;
			this.#parser.feed(this.#held);
			this.#held = '';
		}

		this.#emitter.set_source(normalize_newlines(this.#source));
		this.#parser.finish();
		this.#apply(this.#emitter.flush());
	}

	// Drop everything and start a new document.
	reset() {
		this.#emitter = new MarkdownEmitter();
		this.#parser = new PFMParser(this.#emitter);
		this.#parser.init();
		this.#source = this.#held = this.#fed = '';
		this.#nodes.clear();
		this.#parents.clear();
		this.#synthetic = -1;
		this.root.children = [];
		this.root.attrs = {};
		this.root.closed = this.root.pending = false;
		this.finished = false;
	}

	#apply(batch: unknown[][]) {
		for (const op of batch) {
			switch (op[0]) {
				case 'S':
					this.#schema = op[1] as string[];
					break;
				case 'O':
					this.#open(
						op[1] as number,
						this.#schema[op[2] as number] ?? String(op[2]),
						op[3] as number,
						op[4] === 1,
						op[5] as number,
					);
					break;
				case 'T':
					this.#text(op[1] as number, op[2] as string);
					break;
				case 'A': {
					const node = this.#nodes.get(op[1] as number);

					if (node) node.attrs[op[2] as string] = op[3];
					break;
				}

				case 'C': {
					const node = this.#nodes.get(op[1] as number);

					if (!node) break;
					node.closed = true;

					// A pending paragraph and a delimiter closed unmatched settle at K or R.
					if (
						op[2] !== 1 &&
						!(node.kind === 'paragraph' && node.pending)
					)
						node.pending = false;
					break;
				}

				case 'K': {
					const node = this.#nodes.get(op[1] as number);

					if (node) node.pending = false;
					break;
				}

				case 'X': {
					const node = this.#nodes.get(op[1] as number);

					if (!node) break;
					this.#forget(node.children);
					node.children = [];
					break;
				}

				case 'R':
					this.#revoke(op[1] as number, (op[2] as string) ?? '');
					break;
			}
		}
	}

	#open(
		id: number,
		kind: string,
		parent_id: number,
		pending: boolean,
		extra: number,
	) {
		let node: MarkdownNode;

		if (parent_id === -1) {
			node = this.root;
			node.id = id;
			node.kind = kind;
			node.extra = extra;
			node.pending = pending;
		} else {
			const parent = this.#nodes.get(parent_id);

			if (!parent) return;
			node = new MarkdownNode(id, kind, extra, pending);
			parent.children.push(node);
			this.#parents.set(id, parent);
		}

		this.#nodes.set(id, node);
	}

	#text(id: number, text: string) {
		const node = this.#nodes.get(id);

		if (!node || !text) return;
		const last = node.children.length - 1;

		if (typeof node.children[last] === 'string')
			node.children[last] += text;
		else node.children.push(text);
	}

	#forget(children: MarkdownChild[]) {
		for (const child of children) {
			if (typeof child === 'string') continue;
			this.#forget(child.children);
			this.#nodes.delete(child.id);
			this.#parents.delete(child.id);
		}
	}

	#adopt(children: MarkdownChild[], parent: MarkdownNode) {
		for (const child of children)
			if (typeof child !== 'string')
				this.#parents.set(child.id, parent);
	}

	// R: the node was only a guess. Its delimiter and children rejoin the parent.
	#revoke(id: number, delimiter: string) {
		const node = this.#nodes.get(id);
		const parent = this.#parents.get(id);

		if (!node || !parent) return;

		if (node.kind === 'html' && block_parents.has(parent.kind)) {
			this.#revoke_html(node, parent, delimiter);

			return;
		}

		const siblings = [...parent.children];
		const at = siblings.indexOf(node);

		if (at < 0) return;
		const kids = [...node.children];
		siblings.splice(at, 1, delimiter, ...kids);
		this.#adopt(kids, parent);
		parent.children = merge(siblings);
		this.#nodes.delete(id);
		this.#parents.delete(id);
	}

	// An html element with no close tag in a block context: its line becomes a paragraph.
	#revoke_html(
		node: MarkdownNode,
		parent: MarkdownNode,
		delimiter: string,
	) {
		const siblings = [...parent.children];
		const at = siblings.indexOf(node);

		if (at < 0) return;
		let from = at;
		let to = at + 1;

		while (from > 0 && !is_block(siblings[from - 1])) from--;

		while (to < siblings.length && !is_block(siblings[to])) to++;
		const left = siblings.slice(from, at);
		const right = siblings.slice(at + 1, to);
		const kids = [...node.children];
		let first_block = kids.findIndex(is_block);

		if (first_block < 0) first_block = kids.length;
		const lead = kids.slice(0, first_block);
		const rest = kids.slice(first_block);
		const head = [...left, delimiter, ...lead, ...right];

		let paragraph: MarkdownNode;
		const next = rest[0];

		if (typeof next === 'object' && next.kind === 'paragraph') {
			paragraph = next;
			rest.shift();
			paragraph.children = merge([...head, ...paragraph.children]);
			this.#nodes.delete(node.id);
			this.#parents.delete(node.id);
		} else {
			paragraph = node;
			node.kind = 'paragraph';
			node.attrs = {};
			node.pending = false;
			node.children = merge(head);
		}

		this.#adopt(head, paragraph);

		const moved: MarkdownChild[] = [];
		let run: MarkdownChild[] = [];

		const end_run = () => {
			const only_tags = run.every(
				(c) =>
					(typeof c === 'string' && !c.trim()) ||
					(typeof c !== 'string' && no_paragraph.has(c.kind)),
			);

			if (!run.length) return;

			if (only_tags)
				moved.push(...run.filter((c) => typeof c !== 'string'));
			else {
				const p = new MarkdownNode(this.#synthetic--, 'paragraph');
				p.closed = true;
				p.children = merge(run);
				this.#nodes.set(p.id, p);
				this.#parents.set(p.id, parent);
				this.#adopt(p.children, p);
				moved.push(p);
			}

			run = [];
		};

		for (const item of rest) {
			if (is_block(item)) {
				end_run();
				moved.push(item);
			} else run.push(item);
		}

		end_run();
		this.#adopt(moved, parent);
		this.#parents.set(paragraph.id, parent);
		parent.children = [
			...siblings.slice(0, from),
			paragraph,
			...moved,
			...siblings.slice(to),
		];
	}
}
