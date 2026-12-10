<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import type { Theme } from '@svarness/view';
	import {
		cell_pieces,
		wrap_pieces,
		type CellColors,
		type CellStyle,
		type Piece,
	} from './markdown-cells.ts';

	let {
		head,
		body,
		widths,
		theme,
		colors,
	}: {
		head: MarkdownNode[][];
		body: MarkdownNode[][];
		widths: number[];
		theme: Theme;
		colors: CellColors;
	} = $props();

	type Line =
		| { kind: 'rule'; text: string }
		| {
				kind: 'text';
				cells: { pieces: Piece[]; used: number }[];
				bold: boolean;
		  };

	const rule = (left: string, mid: string, right: string) =>
		left + widths.map((w) => '─'.repeat(w + 2)).join(mid) + right;

	function row_lines(cells: MarkdownNode[], bold: boolean): Line[] {
		const wrapped = widths.map((w, c) =>
			cells[c]
				? wrap_pieces(
						cell_pieces(cells[c].children, cells[c], colors),
						w,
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

	function attributes(style: CellStyle, bold: boolean) {
		return (
			(bold || style.bold ? 1 : 0) |
			(style.italic ? 4 : 0) |
			(style.underline ? 8 : 0) |
			(style.strike ? 128 : 0)
		);
	}
</script>

<box flexShrink={0}>
	{#each lines as line, i (i)}
		{#if line.kind === 'rule'}
			<text flexShrink={0} fg={theme.border} content={line.text}
			></text>
		{:else}
			{@const bold = line.bold}
			<text flexShrink={0} fg={theme.text} whiteSpace="pre"
				><span fg={theme.border}>│</span
				>{#each line.cells as cell, c (c)}{' '}{#each cell.pieces as piece, p (p)}{#if piece.style.href}<a
								href={piece.style.href}
								fg={piece.style.fg}
								attributes={attributes(piece.style, bold)}
								>{piece.text}</a
							>{:else}<span
								fg={piece.style.fg}
								attributes={attributes(piece.style, bold)}
								>{piece.text}</span
							>{/if}{/each}{' '.repeat(
						widths[c] - cell.used + 1,
					)}<span fg={theme.border}>│</span>{/each}</text
			>
		{/if}
	{/each}
</box>
