<script lang="ts">
	import {
		chart_bars,
		split_list_row,
		type DirectiveArgs,
	} from '@sth/directives';
	import { plain_text, type MarkdownNode } from '@sth/markdown';
	import type { Theme } from '../theme';
	import { bar, sparkline } from './bars';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	const nodes = (parent: MarkdownNode, kind: string) =>
		parent.children.filter(
			(c): c is MarkdownNode =>
				typeof c !== 'string' && c.kind === kind,
		);
	// Rows are read again whenever the body grows, so the chart grows with it.
	const rows = $derived.by(() => {
		const out: [string, string][] = [];
		for (const child of node.children) {
			if (typeof child === 'string') continue;
			if (child.kind === 'table')
				for (const row of nodes(child, 'table_row')) {
					const cells = nodes(row, 'table_cell');
					out.push([
						cells[0] ? plain_text(cells[0]) : '',
						cells[1] ? plain_text(cells[1]) : '',
					]);
				}
			else if (child.kind === 'list')
				for (const item of nodes(child, 'list_item'))
					out.push(split_list_row(plain_text(item).trim()));
		}
		return out;
	});
	const data = $derived(chart_bars(rows, streaming && !node.closed));
	const width = $derived(
		Math.max(0, ...data.bars.map((b) => Bun.stringWidth(b.label))),
	);
	const high = $derived(
		Math.max(0, ...data.bars.map((b) => b.value)),
	);
	const title = $derived(args.title ? String(args.title) : '');
	const values = $derived(data.bars.map((b) => b.value));
</script>

<box flexShrink={0}>
	{#if title}<text fg={theme.text} flexShrink={0}><b>{title}</b></text
		>{/if}
	{#if args.type === 'sparkline'}
		<text fg={theme.accent} flexShrink={0} whiteSpace="pre"
			>{sparkline(values)}<span fg={theme.muted}
				>{values.length
					? ` ${Math.min(...values)}–${Math.max(...values)}`
					: ''}</span
			></text
		>
	{:else}
		<text fg={theme.text} flexShrink={0} whiteSpace="pre"
			>{#each data.bars as b, i (i)}<span fg={theme.muted}
					>{b.label +
						' '.repeat(width - Bun.stringWidth(b.label)) +
						' '}</span
				><span fg={theme.accent}
					>{bar(high > 0 ? b.value / high : 0, 20)}</span
				>{' ' + b.value}{i + 1 < data.bars.length
					? '\n'
					: ''}{/each}</text
		>
	{/if}
	{#if !data.bars.length && !data.skipped}<text fg={theme.muted}
			>No data yet</text
		>{/if}
	{#if data.skipped}<text fg={theme.muted} flexShrink={0}
			>{data.skipped}
			{data.skipped === 1 ? 'row' : 'rows'} skipped (not a number)</text
		>{/if}
</box>
