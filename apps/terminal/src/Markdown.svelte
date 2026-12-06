<script lang="ts">
	import {
		inline_role,
		plain_text,
		type MarkdownChild,
		type MarkdownNode,
	} from '@svarness/markdown';
	import Code from './Code.svelte';
	import Directive from './directives/Directive.svelte';
	import { link_target, shown_text } from './markdown-text';
	import Markdown from './Markdown.svelte';
	import { markup_colors, type Theme } from '@svarness/view';
	import { TerminalDimensions } from 'opentui-svelte';
	import { fit_widths } from './markdown-text';

	let {
		node,
		theme,
		streaming = false,
		fg,
		gap = 1,
		width,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
		fg?: string;
		gap?: number;
		// Columns available to this block; defaults to the terminal minus the app padding.
		width?: number;
	} = $props();

	const dimensions = new TerminalDimensions();

	const available = $derived(
		width ?? Math.max(10, dimensions.width - 4),
	);

	const colors = $derived(markup_colors(theme));

	const inline_kinds = new Set([
		'emphasis',
		'strong_emphasis',
		'strikethrough',
		'superscript',
		'subscript',
		'code_span',
		'link',
		'image',
		'hard_break',
		'soft_break',
		'mustache',
		'html',
		'html_comment',
		'svelte_tag',
		'directive_inline',
		'footnote_reference',
		'text',
	]);

	const skipped_kinds = new Set([
		'line_break',
		'definition',
		'frontmatter',
		'import_statement',
	]);

	type Group = {
		key: string;
		node?: MarkdownNode;
		items?: MarkdownChild[];
	};

	// Blocks stay as they are; runs of inline content (a tight list item) share one text.
	let groups = $derived.by(() => {
		const out: Group[] = [];
		let run: MarkdownChild[] = [];

		const end_run = () => {
			if (run.some((c) => typeof c !== 'string' || c.trim()))
				out.push({ key: 'run' + out.length, items: run });
			run = [];
		};

		for (const child of node.children) {
			if (typeof child === 'string' || inline_kinds.has(child.kind))
				run.push(child);
			else if (!skipped_kinds.has(child.kind)) {
				end_run();
				out.push({ key: String(child.id), node: child });
			}
		}

		end_run();

		return out;
	});

	function nodes_of(parent: MarkdownNode, kind: string) {
		return parent.children.filter(
			(c): c is MarkdownNode =>
				typeof c !== 'string' && c.kind === kind,
		);
	}

	const cells_of = (row: MarkdownNode) => nodes_of(row, 'table_cell');

	function table_layout(table: MarkdownNode) {
		const head = nodes_of(table, 'table_header').map(cells_of);
		const body = nodes_of(table, 'table_row').map(cells_of);

		const columns = Math.max(
			0,
			...[...head, ...body].map((r) => r.length),
		);

		const widths = Array.from({ length: columns }, (_, c) =>
			Math.max(
				1,
				...[...head, ...body].map((row) =>
					row[c]
						? Bun.stringWidth(
								row[c].children
									.map((x) => shown_text(x, row[c]))
									.join(''),
							)
						: 0,
				),
			),
		);

		return {
			head,
			body,
			widths: fit_widths(widths, available),
			natural: widths,
		};
	}

	function padding(
		cell: MarkdownNode | undefined,
		width: number,
		align: unknown,
	) {
		const used = cell
			? Bun.stringWidth(
					cell.children.map((x) => shown_text(x, cell)).join(''),
				)
			: 0;

		const spare = width - used;

		let before = 0;

		if (align === 'right') before = spare;
		else if (align === 'center') before = Math.floor(spare / 2);

		return [' '.repeat(before + 1), ' '.repeat(spare - before + 1)];
	}

	const fits = (layout: { widths: number[]; natural: number[] }) =>
		layout.widths.every((w, c) => w === layout.natural[c]);

	const rule = (
		left: string,
		mid: string,
		right: string,
		widths: number[],
	) => left + widths.map((w) => '─'.repeat(w + 2)).join(mid) + right;

	function marker_text(
		checked: unknown,
		ordered: boolean,
		number: number,
	) {
		if (typeof checked === 'boolean') return checked ? '[x]' : '[ ]';

		return ordered ? number + '.' : '•';
	}
</script>

{#snippet inline(
	items: MarkdownChild[],
	parent: MarkdownNode,
	flat = false,
)}
	{#each items as child, i (typeof child === 'string' ? 's' + i : child.id)}
		{#if typeof child === 'string'}{child}{:else}
			{@const role = inline_role(child, parent)}
			{#if role === 'strong'}<b
					>{@render inline(child.children, child, flat)}</b
				>{:else if role === 'emphasis'}<i
					>{@render inline(child.children, child, flat)}</i
				>{:else if role === 'strikethrough'}<span strikethrough
					>{@render inline(child.children, child, flat)}</span
				>{:else if role === 'code'}<span fg={colors.code}
					>{plain_text(child)}</span
				>{:else if role === 'link'}{@const href =
					link_target(child)}<span fg={colors.link} underline
					>{@render inline(child.children, child, flat)}</span
				>{#if href}<span fg={theme.muted}>{' (' + href + ')'}</span
					>{/if}{:else if role === 'image'}<span fg={theme.muted}
					>{'[image: ' + plain_text(child) + ']'}</span
				>{:else if role === 'break' || role === 'soft_break'}{#if flat}{' '}{:else}<br
					/>{/if}{:else if role === 'literal'}{plain_text(
					child,
				)}{:else if child.kind === 'html_comment'}{:else if child.kind === 'footnote_reference'}<span
					fg={theme.muted}>{'[^' + child.attrs.label + ']'}</span
				>{:else}{@render inline(child.children, child, flat)}{/if}
		{/if}
	{/each}
{/snippet}

{#snippet table_row(
	cells: MarkdownNode[],
	widths: number[],
	alignments: unknown[],
	bold: boolean,
)}
	<text flexShrink={0} fg={theme.text} whiteSpace="pre"
		><span fg={theme.border}>│</span
		>{#each widths as width, c (c)}{@const cell =
				cells[c]}{@const pad = padding(
				cell,
				width,
				alignments[c],
			)}{pad[0]}{#if cell}{#if bold}<b
						>{@render inline(cell.children, cell, true)}</b
					>{:else}{@render inline(
						cell.children,
						cell,
						true,
					)}{/if}{/if}{pad[1]}<span fg={theme.border}>│</span
			>{/each}</text
	>
{/snippet}

{#snippet wrapped_row(
	cells: MarkdownNode[],
	widths: number[],
	bold: boolean,
)}
	<box flexDirection="row" flexShrink={0}>
		{#each widths as width, c (c)}
			{@const cell = cells[c]}
			<box
				flexShrink={0}
				width={width + (c === widths.length - 1 ? 4 : 3)}
				paddingX={1}
				border={c === widths.length - 1
					? ['left', 'right']
					: ['left']}
				borderColor={theme.border}
			>
				<text fg={theme.text} wrapMode="word"
					>{#if cell}{#if bold}<b
								>{@render inline(cell.children, cell, true)}</b
							>{:else}{@render inline(
								cell.children,
								cell,
								true,
							)}{/if}{/if}</text
				>
			</box>
		{/each}
	</box>
{/snippet}

{#snippet table(n: MarkdownNode)}
	{@const layout = table_layout(n)}
	{@const alignments = Array.isArray(n.attrs.alignments)
		? n.attrs.alignments
		: []}
	<box flexShrink={0}>
		<text
			fg={theme.border}
			content={rule('┌', '┬', '┐', layout.widths)}
		></text>
		{#each layout.head as cells, r (r)}
			{#if fits(layout)}
				{@render table_row(cells, layout.widths, alignments, true)}
			{:else}
				{@render wrapped_row(cells, layout.widths, true)}
			{/if}
			<text
				fg={theme.border}
				content={rule('├', '┼', '┤', layout.widths)}
			></text>
		{/each}
		{#each layout.body as cells, r (r)}
			{#if fits(layout)}
				{@render table_row(cells, layout.widths, alignments, false)}
			{:else}
				{@render wrapped_row(cells, layout.widths, false)}
			{/if}
		{/each}
		<text
			fg={theme.border}
			content={rule('└', '┴', '┘', layout.widths)}
		></text>
	</box>
{/snippet}

{#snippet list(n: MarkdownNode)}
	{@const items = nodes_of(n, 'list_item')}
	{@const ordered = n.attrs.ordered === true}
	{@const start = Number(n.attrs.start ?? 1)}
	{@const tight = n.attrs.tight === true}
	{@const has_tasks = items.some(
		(item) => typeof item.attrs.checked === 'boolean',
	)}
	{@const ordered_width = String(start + items.length - 1).length + 2}
	{@const plain_width = ordered ? ordered_width : 2}
	{@const marker_width = has_tasks
		? Math.max(4, plain_width)
		: plain_width}
	{#each items as item, i (item.id)}
		{@const checked = item.attrs.checked}
		<box
			flexDirection="row"
			flexShrink={0}
			marginTop={i > 0 && !tight ? 1 : 0}
		>
			<text fg={colors.list} flexShrink={0} width={marker_width}
				>{marker_text(checked, ordered, start + i)}</text
			>
			<box flexGrow={1} flexShrink={1}>
				<Markdown
					node={item}
					{theme}
					{streaming}
					{fg}
					gap={tight ? 0 : 1}
					width={Math.max(10, available - marker_width)}
				/>
			</box>
		</box>
	{/each}
{/snippet}

{#snippet block(n: MarkdownNode)}
	{#if n.kind === 'paragraph'}
		<text flexShrink={0} fg={fg ?? theme.text}
			>{@render inline(n.children, n)}</text
		>
	{:else if n.kind === 'heading'}
		<text flexShrink={0} fg={colors.heading}
			><b
				>{#if n.extra > 2}{'#'.repeat(n.extra) +
						' '}{/if}{@render inline(n.children, n)}</b
			></text
		>
	{:else if n.kind === 'code_fence'}
		<Code
			code={plain_text(n)}
			info={n.attrs.info}
			{theme}
			streaming={streaming && !n.closed}
		/>
	{:else if n.kind === 'block_quote'}
		<box
			flexShrink={0}
			border={['left']}
			borderColor={colors.quote}
			paddingLeft={1}
		>
			<Markdown
				node={n}
				{theme}
				{streaming}
				fg={theme.muted}
				width={Math.max(10, available - 2)}
			/>
		</box>
	{:else if n.kind === 'list'}
		<box flexShrink={0}>{@render list(n)}</box>
	{:else if n.kind === 'thematic_break'}
		<box
			flexShrink={0}
			height={1}
			border={['top']}
			borderColor={colors.rule}
		></box>
	{:else if n.kind === 'table'}
		{@render table(n)}
	{:else if n.kind === 'directive_leaf' || n.kind === 'directive_container'}
		<Directive node={n} {theme} {streaming} />
	{:else}
		<Markdown node={n} {theme} {streaming} {fg} width={available} />
	{/if}
{/snippet}

<box flexShrink={0}>
	{#each groups as group, i (group.key)}
		<box flexShrink={0} marginTop={i > 0 ? gap : 0}>
			{#if group.node}
				{@render block(group.node)}
			{:else if group.items}
				<text flexShrink={0} fg={fg ?? theme.text}
					>{@render inline(group.items, node)}</text
				>
			{/if}
		</box>
	{/each}
</box>
