<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		cell_pieces,
		table_rule,
		wrap_pieces,
		type CellColors,
		type Piece,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		head,
		body,
		widths,
		border,
		text,
		colors,
	}: {
		head: MarkdownNode[][];
		body: MarkdownNode[][];
		widths: number[];
		// The colours of the grid and of cell text.
		border: string;
		text: string;
		colors: CellColors;
	} = $props();

	const { Box, Text, Span, Link, text_width, link_href } =
		get_primitives();

	type Line =
		| { kind: 'rule'; text: string }
		| {
				kind: 'text';
				cells: { pieces: Piece[]; used: number }[];
				bold: boolean;
		  };

	const rule = (left: string, mid: string, right: string) =>
		table_rule(left, mid, right, widths);

	function row_lines(cells: MarkdownNode[], bold: boolean): Line[] {
		const wrapped = widths.map((w, c) =>
			cells[c]
				? wrap_pieces(
						cell_pieces(
							cells[c].children,
							cells[c],
							colors,
							link_href,
						),
						w,
						text_width,
					)
				: [{ pieces: [], used: 0 }],
		);

		const height = Math.max(...wrapped.map((w) => w.length));

		return Array.from({ length: height }, (_, i) => ({
			kind: 'text' as const,
			bold,
			cells: wrapped.map((w) => w[i] ?? { pieces: [], used: 0 }),
		}));
	}

	// One grid: borders, header, joined rules between rows, no padding lines.
	const lines = $derived.by(() => {
		const out: Line[] = [{ kind: 'rule', text: rule('┌', '┬', '┐') }];

		head.forEach((cells) => {
			out.push(...row_lines(cells, true));
			out.push({ kind: 'rule', text: rule('├', '┼', '┤') });
		});

		body.forEach((cells, r) => {
			out.push(...row_lines(cells, false));

			if (r < body.length - 1)
				out.push({ kind: 'rule', text: rule('├', '┼', '┤') });
		});

		out.push({ kind: 'rule', text: rule('└', '┴', '┘') });

		return out;
	});
</script>

<Box flexShrink={0} scroll_x role="table">
	{#each lines as line, i (i)}
		{#if line.kind === 'rule'}
			<Text decorative fg={border} content={line.text} />
		{:else}
			{@const bold = line.bold}
			<Text fg={text} pre role="row"
				><Span decorative fg={border}>│</Span
				>{#each line.cells as cell, c (c)}<Span
						role={bold ? 'columnheader' : 'cell'}
						>{' '}{#each cell.pieces as piece, p (p)}<Span
								fg={piece.style.href ? undefined : piece.style.fg}
								bold={bold || piece.style.bold}
								italic={piece.style.italic}
								strike={piece.style.strike}
								>{#if piece.style.href}<Link
										href={piece.style.href}
										fg={piece.style.fg}>{piece.text}</Link
									>{:else}{piece.text}{/if}</Span
							>{/each}{' '.repeat(widths[c] - cell.used + 1)}</Span
					><Span decorative fg={border}>│</Span>{/each}</Text
			>
		{/if}
	{/each}
</Box>
