<script lang="ts">
	import { find_spec, validate } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import { set_primitives } from '@sth/ui';
	import Callout from '@sth/ui/Callout.svelte';
	import Chart from '@sth/ui/Chart.svelte';
	import Details from '@sth/ui/Details.svelte';
	import Progress from '@sth/ui/Progress.svelte';
	import Tree from '@sth/ui/Tree.svelte';
	import Usage from '@sth/ui/Usage.svelte';
	import { css_theme } from '@sth/view';
	import ChangeView from './directives/ChangeView.svelte';
	import CheckView from './directives/CheckView.svelte';
	import ViewFrame from './directives/ViewFrame.svelte';
	import WidgetView from './directives/WidgetView.svelte';
	import Markdown from './Markdown.svelte';
	import { web_primitives } from './primitives';

	let {
		node,
		streaming = false,
	}: { node: MarkdownNode; streaming?: boolean } = $props();

	set_primitives(web_primitives());

	const name = $derived(String(node.attrs.name ?? ''));
	const spec = $derived(find_spec(name));
	const container = $derived(node.kind === 'directive_container');
	const checked = $derived(
		!spec
			? ({ ok: false, error: 'unknown directive' } as const)
			: spec.kind !== (container ? 'container' : 'leaf')
				? ({
						ok: false,
						error: `is a ${spec.kind} directive; write it as ${spec.kind === 'leaf' ? '::' : ':::'}${name}`,
					} as const)
				: validate(
						name,
						node.attrs.args as Record<string, unknown> | undefined,
					),
	);
</script>

{#if checked.ok}
	{#if name === 'callout'}
		<Callout
			{node}
			args={checked.args}
			theme={css_theme}
			{streaming}
		/>
	{:else if name === 'chart'}
		<Chart {node} args={checked.args} theme={css_theme} {streaming} />
	{:else if name === 'tree'}
		<Tree {node} args={checked.args} theme={css_theme} />
	{:else if name === 'progress'}
		<Progress args={checked.args} theme={css_theme} />
	{:else if name === 'details'}
		<Details
			{node}
			args={checked.args}
			theme={css_theme}
			{streaming}
		/>
	{:else if name === 'usage'}
		<Usage args={checked.args} theme={css_theme} />
	{:else if name === 'change'}
		<ChangeView {node} args={checked.args} />
	{:else if name === 'check'}
		<CheckView {node} />
	{:else if name === 'widget'}
		<WidgetView {node} args={checked.args} />
	{:else if name === 'view'}
		<ViewFrame {node} args={checked.args} />
	{/if}
{:else if !spec?.internal}
	<p class="muted warn">
		⚠ ::{name}: {checked.error}
	</p>
	{#if container}
		<Markdown {node} {streaming} />
	{/if}
{/if}
