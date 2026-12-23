<script lang="ts">
	import type { ImageArea } from '@svarness/domain';
	import {
		inline_role,
		plain_text,
		type InlineRole,
		type MarkdownChild,
		type MarkdownNode,
	} from '@svarness/markdown';
	import {
		cell_padding,
		href_of,
		inline_directive,
		link_target,
		markup_colors,
		nodes_of,
		table_layout,
		table_rule,
		text_pieces,
		type CodeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import { directive_data } from './directives/data.ts';
	import Directive from './directives/directive.svelte';
	import {
		image_runs,
		markdown_groups,
		type BlockDisplay,
	} from './markdown-groups.ts';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import { reply_fold, reply_parts } from './reply/parts.ts';
	import StyledText from './styled-text.svelte';
	import WrappedTable from './wrapped-table.svelte';

	let {
		node,
		theme,
		streaming = false,
		fg,
		gap = 1,
		width,
		display,
		user = false,
		area = 'transcript',
		directory,
	}: {
		node: MarkdownNode;
		display?: BlockDisplay;
		user?: boolean;
		area?: ImageArea;
		directory?: string;
		theme: CodeColors;
		streaming?: boolean;
		fg?: string;
		gap?: number;
		width?: number;
	} = $props();

	const {
		Box,
		Text,
		Span,
		Link,
		Image,
		show_images,
		text_width,
		link_href: resolve,
		block_room,
	} = get_primitives();

	const link_href = (href: string, kind?: 'path') =>
		resolve(href, kind, directory);

	const room = block_room();

	const available = $derived(width ?? room());

	const data = directive_data();
	const parts = reply_parts();

	const colors = $derived({
		...theme,
		...markup_colors(theme),
		badge_style: data.badge_style?.(),
		mention: user ? theme.accent : undefined,
	});

	const table_text = $derived(user ? theme.user : theme.text);
	const groups = $derived(markdown_groups(node, display));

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

{#snippet inline_text(
	text: string,
	linked: boolean,
	mention?: string,
)}
	{#if linked || (!text.includes(':') && !(mention && text.includes('@')))}
		{text}
	{:else}
		{#each text_pieces(text, link_href, {}, mention) as piece, i (i)}
			{#if piece.style.href}
				<Link href={piece.style.href} fg={colors.link}>
					{piece.text}
				</Link>
			{:else if piece.style.fg}
				<Span fg={piece.style.fg} bold={piece.style.bold}>
					{piece.text}
				</Span>
			{:else}
				{piece.text}
			{/if}
		{/each}
	{/if}
{/snippet}

{#snippet inline(
	items: MarkdownChild[],
	parent: MarkdownNode,
	flat = false,
	linked = false,
)}
	{#each items as child, i (typeof child === 'string' ? 's' + i : child.id)}
		{#if typeof child === 'string'}
			{@render inline_text(child, linked, colors.mention)}
		{:else}
			{@render inline_node(
				child,
				inline_role(child, parent),
				flat,
				linked,
			)}
		{/if}
	{/each}
{/snippet}

{#snippet inline_node(
	n: MarkdownNode,
	role: InlineRole,
	flat: boolean,
	linked: boolean,
)}
	{#if role === 'strong' || role === 'emphasis' || role === 'strikethrough'}
		{@render styled_text(n, role, flat, linked)}
	{:else if role === 'link'}
		{@render inline_link(n, flat)}
	{:else if role === 'directive'}
		{const { text, style } = $derived(
			inline_directive(n, colors, link_href),
		)}
		{#if style.href}
			<Link href={style.href} fg={style.fg}>{text}</Link>
		{:else}
			<Span fg={style.fg} bg={style.bg} bold={style.bold}>
				{text}
			</Span>
		{/if}
	{:else if role === 'code'}
		<Span fg={colors.code}>
			{@render inline_text(plain_text(n), linked)}
		</Span>
	{:else if role === 'image'}
		<Span fg={theme.muted}>{'[image: ' + plain_text(n) + ']'}</Span>
	{:else if role === 'break' || role === 'soft_break'}
		{flat ? ' ' : '\n'}
	{:else if role === 'literal'}
		{plain_text(n)}
	{:else if n.kind === 'footnote_reference'}
		<Span fg={theme.muted}>{'[^' + n.attrs.label + ']'}</Span>
	{:else if n.kind !== 'html_comment'}
		{@render inline(n.children, n, flat, linked)}
	{/if}
{/snippet}

{#snippet styled_text(
	n: MarkdownNode,
	role: InlineRole,
	flat: boolean,
	linked: boolean,
)}
	<Span
		bold={role === 'strong'}
		italic={role === 'emphasis'}
		strike={role === 'strikethrough'}
	>
		{@render inline(n.children, n, flat, linked)}
	</Span>
{/snippet}

{#snippet inline_link(n: MarkdownNode, flat: boolean)}
	{const target = $derived(link_target(n, link_href))}
	<Link href={link_href(href_of(n))} fg={colors.link}>
		{@render inline(n.children, n, flat, true)}{#if target}
			<Span fg={theme.muted}>{' (' + target + ')'}</Span>
		{/if}
	</Link>
{/snippet}

{#snippet table_row(
	cells: MarkdownNode[],
	widths: number[],
	used: ReadonlyMap<MarkdownNode, number>,
	alignments: unknown[],
	bold: boolean,
)}
	<Text fg={table_text} pre>
		<Span fg={theme.border}>
			│
		</Span>{#each widths as width, c (c)}{const cell = $derived(
				cells[c],
			)}{const pad = $derived(
				cell_padding(used.get(cell) ?? 0, width, alignments[c]),
			)}{pad[0]}{#if cell}{#if bold}<Span bold>
						{@render inline(cell.children, cell, true)}
					</Span>{:else}{@render inline(
						cell.children,
						cell,
						true,
					)}{/if}{/if}{pad[1]}<Span fg={theme.border}>│</Span>{/each}
	</Text>
{/snippet}

{#snippet table(n: MarkdownNode)}
	{const layout = $derived(
		table_layout(n, available, colors, link_href, text_width),
	)}
	{const alignments = $derived(
		Array.isArray(n.attrs.alignments) ? n.attrs.alignments : [],
	)}
	{#if fits(layout)}
		<Box flexShrink={0}>
			<Text
				fg={theme.border}
				content={table_rule('┌', '┬', '┐', layout.widths)}
			/>
			{#each layout.head as cells, r (r)}
				{@render table_row(
					cells,
					layout.widths,
					layout.used,
					alignments,
					true,
				)}
				<Text
					fg={theme.border}
					content={table_rule('├', '┼', '┤', layout.widths)}
				/>
			{/each}
			{#each layout.body as cells, r (r)}
				{@render table_row(
					cells,
					layout.widths,
					layout.used,
					alignments,
					false,
				)}
			{/each}
			<Text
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
			text={table_text}
			{colors}
		/>
	{/if}
{/snippet}

{#snippet list(n: MarkdownNode)}
	{const items = $derived(nodes_of(n, 'list_item'))}
	{const ordered = $derived(n.attrs.ordered === true)}
	{const start = $derived(Number(n.attrs.start ?? 1))}
	{const tight = $derived(n.attrs.tight === true)}
	{const has_tasks = $derived(
		items.some((item) => typeof item.attrs.checked === 'boolean'),
	)}
	{const ordered_width = $derived(
		String(start + items.length - 1).length + 2,
	)}
	{const plain_width = $derived(ordered ? ordered_width : 2)}
	{const marker_width = $derived(
		has_tasks ? Math.max(4, plain_width) : plain_width,
	)}
	{#each items as item, i (item.id)}
		<Box
			flexDirection="row"
			flexShrink={0}
			marginTop={i > 0 && !tight ? 1 : 0}
		>
			<Box flexShrink={0} width={marker_width}>
				<Text fg={colors.list}>
					{marker_text(item.attrs.checked, ordered, start + i)}
				</Text>
			</Box>
			<Box flexGrow={1} flexShrink={1}>
				<Markdown
					node={item}
					{user}
					{area}
					{directory}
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

{#snippet prose(items: MarkdownChild[], parent: MarkdownNode)}
	{const heading = $derived(parent.kind === 'heading')}
	{#each show_images(area) ? image_runs(items) : [{ text: items }] as run, i (i)}
		{#if 'text' in run}
			<Text
				fg={heading ? colors.heading : (fg ?? theme.text)}
				bold={heading}
				pre
				wrap
			>
				{#if heading && i === 0 && parent.extra > 2}{'#'.repeat(
						parent.extra,
					) + ' '}{/if}{@render inline(run.text, parent)}
			</Text>
		{:else}
			{const alt = $derived(plain_text(run.image) || 'Image')}
			<Image
				source={String(run.image.attrs.src)}
				{alt}
				{area}
				{directory}
				width={available}
			/>
			{#if run.link}
				<Text wrap>
					<Link href={link_href(href_of(run.link))} fg={colors.link}>
						{alt}
					</Link>
				</Text>
			{/if}
		{/if}
	{/each}
{/snippet}

{#snippet block(n: MarkdownNode)}
	{#if n.kind === 'paragraph' || n.kind === 'heading'}
		{@render prose(n.children, n)}
	{:else if n.kind === 'literal_block'}
		<Text fg={fg ?? theme.text} pre wrap content={plain_text(n)} />
	{:else if n.kind === 'code_fence'}
		<StyledText
			code={plain_text(n) + (user ? '\n' : '')}
			info={n.attrs.info}
			{theme}
			streaming={streaming && !n.closed}
		/>
	{:else if n.kind === 'block_quote'}
		<Box
			flexShrink={0}
			border={['left']}
			borderColor={colors.quote}
			paddingLeft={1}
		>
			<Markdown
				node={n}
				{user}
				{area}
				{directory}
				{theme}
				{streaming}
				fg={theme.muted}
				width={Math.max(10, available - 2)}
			/>
		</Box>
	{:else if n.kind === 'list'}
		<Box flexShrink={0}>{@render list(n)}</Box>
	{:else if n.kind === 'thematic_break'}
		<Box
			flexShrink={0}
			height={1}
			border={['top']}
			borderColor={colors.rule}
		></Box>
	{:else if n.kind === 'table'}
		{@render table(n)}
	{:else if n.kind === 'directive_leaf' || n.kind === 'directive_container'}
		<Directive node={n} {theme} {streaming} {area} {directory} />
	{:else}
		<Markdown
			node={n}
			{theme}
			{area}
			{directory}
			{user}
			{streaming}
			{fg}
			width={available}
		/>
	{/if}
{/snippet}

{#snippet blocks(parts: MarkdownNode[])}
	{#each parts as part (part.id)}
		{@render block(part)}
	{/each}
{/snippet}

<Box flexShrink={0}>
	{#each groups as group, i (group.key)}
		<Box flexShrink={0} marginTop={i > 0 ? gap : 0}>
			{const fold = $derived('fold' in group && group.fold)}
			{#if fold && fold.summary}
				<ActivityRow
					{theme}
					inline
					brief
					summary={fold.summary}
					{...reply_fold(parts, fold.parts.length > 0)}
				>
					{@render blocks(fold.parts)}
				</ActivityRow>
			{:else if fold}
				{@render blocks(fold.parts)}
			{:else if 'node' in group}
				{@render block(group.node)}
			{:else}
				{@render prose(group.items, node)}
			{/if}
		</Box>
	{/each}
</Box>
