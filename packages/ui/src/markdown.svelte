<script lang="ts">
	import { diagnostics_warning } from '@svarness/core';
	import {
		inline_role,
		plain_text,
		type MarkdownChild,
		type MarkdownNode,
	} from '@svarness/markdown';
	import {
		cell_padding,
		href_of,
		link_target,
		markup_colors,
		nodes_of,
		table_layout,
		table_rule,
		type CodeColors,
		type reply_activity,
	} from '@svarness/view';
	import CalloutBox from './callout-box.svelte';
	import ClickRow from './click-row.svelte';
	import Code from './code.svelte';
	import Directive from './directive.svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import WrappedTable from './wrapped-table.svelte';

	let {
		node,
		theme,
		streaming = false,
		fg,
		gap = 1,
		width,
		display,
		open = false,
	}: {
		node: MarkdownNode;
		// No entry: draw normally. False: omit. A summary: fold in place.
		display?: ReturnType<typeof reply_activity>['display'];
		open?: boolean;
		theme: CodeColors;
		streaming?: boolean;
		// The colour of plain text, when it is not the theme's.
		fg?: string;
		gap?: number;
		// Cells available to this block, for fitting tables. Without it, the
		// room the app gives a block of a reply; the page has none and lets
		// a wide table scroll.
		width?: number;
	} = $props();

	const { Box, Text, Span, Link, text_width, link_href, block_room } =
		get_primitives();

	const room = block_room();

	const available = $derived(width ?? room() ?? Infinity);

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
			else if (
				!skipped_kinds.has(child.kind) &&
				display?.get(child.id) !== false
			) {
				end_run();
				out.push({ key: String(child.id), node: child });
			}
		}

		end_run();

		return out;
	});

	const fits = (layout: { widths: number[]; natural: number[] }) =>
		layout.widths.every((w, c) => w === layout.natural[c]);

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
			{#if role === 'strong'}<Span bold
					>{@render inline(child.children, child, flat)}</Span
				>{:else if role === 'emphasis'}<Span italic
					>{@render inline(child.children, child, flat)}</Span
				>{:else if role === 'strikethrough'}<Span strike
					>{@render inline(child.children, child, flat)}</Span
				>{:else if role === 'code'}<Span role="code" fg={colors.code}
					>{plain_text(child)}</Span
				>{:else if role === 'link'}{@const target = link_target(
					child,
					link_href,
				)}<Link href={link_href(href_of(child))} fg={colors.link}
					>{@render inline(child.children, child, flat)}</Link
				>{#if target}<Span fg={theme.muted}
						>{' (' + target + ')'}</Span
					>{/if}{:else if role === 'image'}<Span fg={theme.muted}
					>{'[image: ' + plain_text(child) + ']'}</Span
				>{:else if role === 'break' || role === 'soft_break'}{flat
					? ' '
					: '\n'}{:else if role === 'literal'}{plain_text(
					child,
				)}{:else if child.kind === 'html_comment'}{:else if child.kind === 'footnote_reference'}<Span
					fg={theme.muted}>{'[^' + child.attrs.label + ']'}</Span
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
	<Text fg={theme.text} pre role="row"
		><Span decorative fg={theme.border}>│</Span
		>{#each widths as width, c (c)}{@const cell =
				cells[c]}{@const pad = cell_padding(
				cell,
				width,
				alignments[c],
				link_href,
				text_width,
			)}<Span role={bold ? 'columnheader' : 'cell'}
				>{pad[0]}{#if cell}{#if bold}<Span bold
							>{@render inline(cell.children, cell, true)}</Span
						>{:else}{@render inline(
							cell.children,
							cell,
							true,
						)}{/if}{/if}{pad[1]}</Span
			><Span decorative fg={theme.border}>│</Span>{/each}</Text
	>
{/snippet}

{#snippet table(n: MarkdownNode)}
	{@const layout = table_layout(n, available, link_href, text_width)}
	{@const alignments = Array.isArray(n.attrs.alignments)
		? n.attrs.alignments
		: []}
	{#if fits(layout)}
		<Box flexShrink={0} scroll_x role="table">
			<Text
				decorative
				fg={theme.border}
				content={table_rule('┌', '┬', '┐', layout.widths)}
			/>
			{#each layout.head as cells, r (r)}
				{@render table_row(cells, layout.widths, alignments, true)}
				<Text
					decorative
					fg={theme.border}
					content={table_rule('├', '┼', '┤', layout.widths)}
				/>
			{/each}
			{#each layout.body as cells, r (r)}
				{@render table_row(cells, layout.widths, alignments, false)}
			{/each}
			<Text
				decorative
				fg={theme.border}
				content={table_rule('└', '┴', '┘', layout.widths)}
			/>
		</Box>
	{:else}
		<WrappedTable
			head={layout.head}
			body={layout.body}
			widths={layout.widths}
			border={theme.border}
			text={theme.text}
			colors={{
				code: colors.code,
				link: colors.link,
				muted: theme.muted,
			}}
		/>
	{/if}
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
		<Box
			flexDirection="row"
			flexShrink={0}
			marginTop={i > 0 && !tight ? 1 : 0}
			role="listitem"
		>
			<Box
				flexShrink={0}
				width={marker_width}
				decorative={typeof checked !== 'boolean'}
			>
				<Text
					fg={colors.list}
					role={typeof checked === 'boolean' ? 'checkbox' : undefined}
					checked={checked === true}
					>{marker_text(checked, ordered, start + i)}</Text
				>
			</Box>
			<Box flexGrow={1} flexShrink={1}>
				<Markdown
					node={item}
					{theme}
					{streaming}
					{fg}
					gap={tight ? 0 : 1}
					width={Math.max(10, available - marker_width)}
				/>
			</Box>
		</Box>
	{/each}
{/snippet}

{#snippet block(n: MarkdownNode)}
	{#if n.kind === 'paragraph'}
		<Text fg={fg ?? theme.text} pre wrap role="paragraph"
			>{@render inline(n.children, n)}</Text
		>
	{:else if n.kind === 'heading'}
		<Text
			fg={colors.heading}
			bold
			pre
			wrap
			role="heading"
			level={n.extra}
			>{#if n.extra > 2}<Span decorative
					>{'#'.repeat(n.extra) + ' '}</Span
				>{/if}{@render inline(n.children, n)}</Text
		>
	{:else if n.kind === 'code_fence'}
		<Code
			code={plain_text(n)}
			info={n.attrs.info}
			{theme}
			streaming={streaming && !n.closed}
		/>
	{:else if n.kind === 'block_quote'}
		<Box
			flexShrink={0}
			role="blockquote"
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
		</Box>
	{:else if n.kind === 'list'}
		<Box flexShrink={0} role="list">{@render list(n)}</Box>
	{:else if n.kind === 'thematic_break'}
		<Box
			flexShrink={0}
			height={1}
			role="separator"
			border={['top']}
			borderColor={colors.rule}
		></Box>
	{:else if n.kind === 'table'}
		{@render table(n)}
	{:else if n.kind === 'directive_leaf' || n.kind === 'directive_container'}
		<Directive node={n} {theme} {streaming} />
	{:else}
		<Markdown node={n} {theme} {streaming} {fg} width={available} />
	{/if}
{/snippet}

{#snippet diagnostics(parts: MarkdownNode[])}
	{#each parts as part (part.id)}
		{#if part.attrs.info === diagnostics_warning}
			<CalloutBox kind="warning" {theme}>
				<Text
					fg={theme.text}
					pre
					wrap
					content={plain_text(part).trimEnd()}
				/>
			</CalloutBox>
		{:else}
			{@render block(part)}
		{/if}
	{/each}
{/snippet}

<Box flexShrink={0}>
	{#each groups as group, i (group.key)}
		<Box flexShrink={0} marginTop={i > 0 ? gap : 0}>
			{#if group.node}
				{@const report = display?.get(group.node.id)}
				{#if report && report.summary}
					<ClickRow summary={report.summary} {theme} {open} brief>
						{@render diagnostics(report.parts)}
					</ClickRow>
				{:else if report}
					{@render diagnostics(report.parts)}
				{:else}
					{@render block(group.node)}
				{/if}
			{:else if group.items}
				<Text fg={fg ?? theme.text} pre wrap
					>{@render inline(group.items, node)}</Text
				>
			{/if}
		</Box>
	{/each}
</Box>
