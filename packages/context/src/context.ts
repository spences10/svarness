// Inlined as text, so the schema ships inside a bundle.
import schema from './schema.sql' with { type: 'text' };
import type { ContextStore } from '@svarness/core';
import { apply_schema } from '@svarness/sqlite';
import type { Database } from 'bun:sqlite';
import { createHash, randomUUID } from 'node:crypto';

export const chunk_bytes = 4096;

export type Chunk = { title: string; content: string };

const bytes = (text: string) => Buffer.byteLength(text);

// Split one over-long line at code point boundaries.
function split_line(line: string, max: number) {
	const parts: string[] = [];

	let part = '',
		size = 0;

	for (const ch of line) {
		const n = bytes(ch);

		if (size + n > max) {
			parts.push(part);
			part = '';
			size = 0;
		}

		part += ch;
		size += n;
	}

	if (part) parts.push(part);

	return parts;
}

// Sections start at a markdown heading outside a code fence. Text before the
// first heading is its own section. Without headings the text is one section.
function sections(lines: string[]) {
	const out: { heading?: string; start: number; end: number }[] = [];
	let fence = false;

	let current = {
		heading: undefined as string | undefined,
		start: 0,
	};

	for (let i = 0; i < lines.length; i++) {
		if (/^\s{0,3}(```|~~~)/.test(lines[i])) fence = !fence;
		const match = !fence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[i]);

		if (!match) continue;

		if (i > current.start) out.push({ ...current, end: i });
		current = { heading: match[1], start: i };
	}

	out.push({ ...current, end: lines.length });

	return out;
}

// Chunks are at most `max` bytes. Split on headings when present, else by lines.
export function chunk_text(text: string, max = chunk_bytes): Chunk[] {
	if (!text) return [];
	const lines = text.split('\n');

	// Keep newlines inside the content so chunks concatenate to the original.
	const pieces = lines.map((l, i) =>
		i < lines.length - 1 ? l + '\n' : l,
	);

	if (pieces.at(-1) === '') pieces.pop();
	const chunks: Chunk[] = [];

	for (const { heading, start, end } of sections(pieces)) {
		let content = '',
			first = start,
			last = start,
			count = 0;

		const flush = () => {
			if (!content) return;
			const range = `lines ${first + 1}–${last + 1}`;
			chunks.push({
				title: !heading
					? range
					: count
						? `${heading} (${range})`
						: heading,
				content,
			});
			content = '';
			count++;
		};

		count = 0;

		for (let i = start; i < end; i++) {
			const parts =
				bytes(pieces[i]) > max
					? split_line(pieces[i], max)
					: [pieces[i]];

			for (const part of parts) {
				if (content && bytes(content) + bytes(part) > max) flush();

				if (!content) first = i;
				last = i;
				content += part;
			}
		}

		flush();
	}

	return chunks;
}

// Quote every word so query text can never be read as FTS syntax.
export function fts_query(query: string) {
	const words = query.match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [];

	return words
		.slice(0, 16)
		.map((w) => `"${w}"`)
		.join(' OR ');
}

export function open_context(db: Database) {
	apply_schema(db, 'context', 1, schema);

	const add_source = db.prepare(
		`INSERT INTO context_sources
		(id, workspace, session_id, tool, summary, created_at, bytes, lines, content_hash)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	);

	const add_chunk = db.prepare(
		`INSERT INTO context_chunks (source_id, ordinal, title, content, bytes)
		VALUES (?, ?, ?, ?, ?)`,
	);

	const find = db.prepare<
		{ id: string; ordinal: number; title: string; snippet: string },
		[string, string, string, number]
	>(`SELECT s.id, c.ordinal, c.title,
			snippet(context_fts, 1, '[', ']', '…', 24) AS snippet
		FROM context_fts
		JOIN context_chunks c ON c.id = context_fts.rowid
		JOIN context_sources s ON s.id = c.source_id
		WHERE context_fts MATCH ?1 AND s.workspace = ?2 AND s.session_id = ?3
		ORDER BY rank LIMIT ?4`);

	const fetch = db.prepare<
		{ ordinal: number; title: string; content: string },
		[string, string, string, number, number]
	>(`SELECT c.ordinal, c.title, c.content
		FROM context_chunks c JOIN context_sources s ON s.id = c.source_id
		WHERE s.id = ?1 AND s.workspace = ?2 AND s.session_id = ?3
			AND c.ordinal BETWEEN ?4 AND ?5 ORDER BY c.ordinal`);

	const delete_old = db.prepare(
		'DELETE FROM context_sources WHERE workspace = ? AND created_at < ?',
	);

	const store = db.transaction(
		(
			workspace: string,
			session_id: string,
			input: Parameters<ContextStore['capture']>[0],
		) => {
			const chunks = chunk_text(input.text);
			const id = randomUUID().replaceAll('-', '').slice(0, 12);
			const size = bytes(input.text);

			const lines =
				input.text.split('\n').length -
				(input.text.endsWith('\n') ? 1 : 0);

			add_source.run(
				id,
				workspace,
				session_id,
				input.tool,
				input.summary,
				Date.now(),
				size,
				lines,
				createHash('sha256').update(input.text).digest('hex'),
			);
			chunks.forEach((c, i) =>
				add_chunk.run(id, i, c.title, c.content, bytes(c.content)),
			);

			return { id, bytes: size, lines, chunks: chunks.length };
		},
	);

	return {
		store: (workspace: string, session_id: string): ContextStore => {
			return {
				capture: (input) => store(workspace, session_id, input),
				search(query, limit = 8) {
					const expression = fts_query(query);

					if (!expression) return [];

					return find.all(
						expression,
						workspace,
						session_id,
						Math.max(1, Math.min(50, Math.trunc(limit))),
					);
				},
				get: (id, from = 0, to = Number.MAX_SAFE_INTEGER) =>
					fetch.all(id, workspace, session_id, from, to),
			};
		},
		// Deletes sources of this workspace created more than older_than_ms ago.
		purge: (workspace: string, older_than_ms: number): number =>
			delete_old.run(workspace, Date.now() - older_than_ms).changes,
	};
}
