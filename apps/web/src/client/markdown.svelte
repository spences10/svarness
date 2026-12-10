<script lang="ts">
	import {
		inline_role,
		plain_text,
		type MarkdownChild,
		type MarkdownNode,
	} from '@svarness/markdown';
	import Code from '@svarness/ui/code.svelte';
	import { css_code_colors } from '@svarness/view';
	import Directive from './directive.svelte';
	import { link_href } from './link-href.ts';
	import Markdown from './markdown.svelte';

	let {
		node,
		streaming = false,
	}: { node: MarkdownNode; streaming?: boolean } = $props();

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

	// Blocks stay as they are; runs of inline content (a tight list item) share one span.
	const groups = $derived.by(() => {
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

	const align = (alignments: unknown, i: number) => {
		const value = Array.isArray(alignments) ? alignments[i] : null;

		return value === 'left' || value === 'right' || value === 'center'
			? value
			: undefined;
	};
</script>

{#snippet inline(items: MarkdownChild[], parent: MarkdownNode)}
	{#each items as child, i (typeof child === 'string' ? 's' + i : child.id)}
		{#if typeof child === 'string'}{child}{:else}
			{@const role = inline_role(child, parent)}
			{#if role === 'strong'}<strong
					>{@render inline(child.children, child)}</strong
				>{:else if role === 'emphasis'}<em
					>{@render inline(child.children, child)}</em
				>{:else if role === 'strikethrough'}<s
					>{@render inline(child.children, child)}</s
				>{:else if role === 'superscript'}<sup
					>{@render inline(child.children, child)}</sup
				>{:else if role === 'subscript'}<sub
					>{@render inline(child.children, child)}</sub
				>{:else if role === 'code'}<code class="inline"
					>{plain_text(child)}</code
				>{:else if role === 'link'}{@const href = link_href(
					String(child.attrs.href ?? ''),
				)}{#if href}<a
						{href}
						target="_blank"
						rel="noopener noreferrer"
						>{@render inline(child.children, child)}</a
					>{:else}{@render inline(
						child.children,
						child,
					)}{/if}{:else if role === 'image'}<span class="muted"
					>[image: {plain_text(child)}]</span
				>{:else if role === 'break'}<br
				/>{:else if role === 'soft_break'}{'\n'}{:else if role === 'literal'}{plain_text(
					child,
				)}{:else if child.kind === 'html_comment'}{:else if child.kind === 'footnote_reference'}<sup
					class="muted">[^{child.attrs.label}]</sup
				>{:else}{@render inline(child.children, child)}{/if}
		{/if}
	{/each}
{/snippet}

{#snippet table(n: MarkdownNode)}
	{@const head = nodes_of(n, 'table_header').map(cells_of)}
	{@const body = nodes_of(n, 'table_row').map(cells_of)}
	<div class="table-wrap">
		<table>
			{#if head.length}
				<thead>
					{#each head as cells, r (r)}
						<tr>
							{#each cells as cell, c (c)}
								<th style:text-align={align(n.attrs.alignments, c)}
									>{@render inline(cell.children, cell)}</th
								>
							{/each}
						</tr>
					{/each}
				</thead>
			{/if}
			<tbody>
				{#each body as cells, r (r)}
					<tr>
						{#each cells as cell, c (c)}
							<td style:text-align={align(n.attrs.alignments, c)}
								>{@render inline(cell.children, cell)}</td
							>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

{#snippet list(n: MarkdownNode)}
	{@const items = nodes_of(n, 'list_item')}
	{@const ordered = n.attrs.ordered === true}
	{@const start = Number(n.attrs.start ?? 1)}
	{@const tight = n.attrs.tight === true}
	<svelte:element
		this={ordered ? 'ol' : 'ul'}
		class:tight
		start={ordered && start !== 1 ? start : undefined}
	>
		{#each items as item (item.id)}
			{@const checked = item.attrs.checked}
			<li class:task={typeof checked === 'boolean'}>
				{#if typeof checked === 'boolean'}<input
						type="checkbox"
						{checked}
						disabled
					/>{/if}
				<Markdown node={item} {streaming} />
			</li>
		{/each}
	</svelte:element>
{/snippet}

{#snippet block(n: MarkdownNode)}
	{#if n.kind === 'paragraph'}
		<p>{@render inline(n.children, n)}</p>
	{:else if n.kind === 'heading'}
		<svelte:element
			this={'h' + Math.min(6, Math.max(1, n.extra || 1))}
			>{@render inline(n.children, n)}</svelte:element
		>
	{:else if n.kind === 'code_fence'}
		<Code
			code={plain_text(n)}
			info={n.attrs.info}
			theme={css_code_colors}
			streaming={streaming && !n.closed}
		/>
	{:else if n.kind === 'block_quote'}
		<blockquote><Markdown node={n} {streaming} /></blockquote>
	{:else if n.kind === 'list'}
		{@render list(n)}
	{:else if n.kind === 'thematic_break'}
		<hr />
	{:else if n.kind === 'table'}
		{@render table(n)}
	{:else if n.kind === 'directive_leaf' || n.kind === 'directive_container'}
		<Directive node={n} {streaming} />
	{:else}
		<Markdown node={n} {streaming} />
	{/if}
{/snippet}

<div class="md">
	{#each groups as group (group.key)}
		{#if group.node}
			{@render block(group.node)}
		{:else if group.items}
			<span class="run">{@render inline(group.items, node)}</span>
		{/if}
	{/each}
</div>
