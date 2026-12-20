<script module lang="ts">
	import {
		chart_bars,
		type DirectiveArgs,
	} from '@svarness/directives';
	import {
		chart_rows,
		nodes_of,
		read_directive,
		read_label,
		tree_entries,
	} from '@svarness/presentation';
	import type { Component } from 'svelte';
	import { Callout, Chart, Progress, Tree } from '../blocks.ts';
	import ChangeView from '../change-view.svelte';
	import CheckView from '../check/view.svelte';
	import ClickRow from '../click-row.svelte';
	import CommandView from '../commands/view.svelte';
	import Markdown from '../markdown.svelte';
	import {
		get_primitives,
		set_block_theme,
		type DirectiveProps,
	} from '../primitives.ts';
	import { reply_parts } from '../reply/parts.ts';
	import SkillView from '../skill-view.svelte';
	import WidgetView from '../widgets/view.svelte';
	import Usage from './usage.svelte';

	const directive_renderers = new Map<
		string,
		Component<DirectiveProps & { args: DirectiveArgs }>
	>([
		['usage', Usage],
		['change', ChangeView],
		['check', CheckView],
		['command', CommandView],
		['widget', WidgetView],
		['skill', SkillView],
	]);
</script>

<script lang="ts">
	let { node, theme, streaming = false }: DirectiveProps = $props();

	const { Text, Link, View, link_href } = get_primitives();
	const parts = reply_parts();

	set_block_theme(() => theme);

	const { name, spec, container, checked, record } = $derived(
		read_directive(node),
	);

	const Draw = $derived(directive_renderers.get(name));
	const visible = $derived(!record || parts?.owns(node.id));
</script>

{#if checked.ok && visible}
	{@const args = checked.args}
	{#if Draw}
		<Draw {node} {args} {theme} {streaming} />
	{:else if name === 'callout'}
		<Callout {...args}>
			<Markdown {node} {theme} {streaming} />
		</Callout>
	{:else if name === 'details'}
		<ClickRow summary={String(args.summary)} {theme}>
			<Markdown {node} {theme} {streaming} />
		</ClickRow>
	{:else if name === 'progress'}
		<Progress {...args} />
	{:else if name === 'chart'}
		<Chart
			{...args}
			parsed={chart_bars(chart_rows(node), streaming && !node.closed)}
		/>
	{:else if name === 'tree'}
		<Tree
			{...args}
			entries={nodes_of(node, 'list').flatMap(tree_entries)}
		/>
	{:else if name === 'view'}
		<View index={Number(args.index)} {theme} />
	{:else if name === 'read'}
		{@const read = parts?.read?.(Number(args.index))}
		{#if read}
			{@const href = read.failed ? '' : link_href(read.path, 'path')}
			{@const label = read_label(read.path, read.failed)}
			<Text fg={read.failed ? theme.danger : theme.muted} wrap>
				{#if href}<Link {href}>{label}</Link>{:else}{label}{/if}
			</Text>
		{/if}
	{/if}
{:else if !spec?.internal}
	<Text
		fg={theme.muted}
		wrap
		content={`⚠ ::${name}: ${checked.ok ? 'no component' : checked.error}`}
	/>
	{#if container}
		<Markdown {node} {theme} {streaming} />
	{/if}
{/if}
