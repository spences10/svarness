<script module lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import { read_directive, read_label } from '@svarness/view';
	import type { Component } from 'svelte';
	import Callout from './callout.svelte';
	import ChangeView from './change-view.svelte';
	import Chart from './chart.svelte';
	import CheckView from './check-view.svelte';
	import CommandView from './command-view.svelte';
	import Details from './details.svelte';
	import Markdown from './markdown.svelte';
	import {
		get_primitives,
		type DirectiveProps,
	} from './primitives.ts';
	import Progress from './progress.svelte';
	import { reply_parts } from './reply-parts.ts';
	import SkillView from './skill-view.svelte';
	import Tree from './tree.svelte';
	import Usage from './usage.svelte';
	import WidgetView from './widget-view.svelte';

	// A view is different: each app supplies its own isolated host.
	const directive_renderers = new Map<
		string,
		Component<DirectiveProps & { args: DirectiveArgs }>
	>([
		['callout', Callout],
		['chart', Chart],
		['tree', Tree],
		['progress', Progress],
		['details', Details],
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

	const { name, spec, container, checked, record } = $derived(
		read_directive(node),
	);

	const Draw = $derived(directive_renderers.get(name));
	const visible = $derived(!record || parts?.owns(node.id));
</script>

{#if checked.ok && visible && name === 'view'}
	<View index={Number(checked.args.index)} {theme} />
{:else if checked.ok && visible && name === 'read'}
	{@const read = parts?.read?.(Number(checked.args.index))}
	{#if read}
		{@const href = read.failed ? '' : link_href(read.path, 'path')}
		{@const label = read_label(read.path, read.failed)}
		<Text fg={read.failed ? theme.danger : theme.muted} wrap
			>{#if href}<Link {href}>{label}</Link>{:else}{label}{/if}</Text
		>
	{/if}
{:else if checked.ok && visible && Draw}
	<Draw {node} args={checked.args} {theme} {streaming} />
{:else if !spec?.internal}
	<Text
		role="paragraph"
		fg={theme.muted}
		wrap
		content={`⚠ ::${name}: ${checked.ok ? 'no component' : checked.error}`}
	/>
	{#if container}
		<Markdown {node} {theme} {streaming} />
	{/if}
{/if}
