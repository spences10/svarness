<script lang="ts">
	import { find_spec, validate } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_primitives } from '@svarness/ui';
	import Callout from '@svarness/ui/callout.svelte';
	import ChangeView from '@svarness/ui/change-view.svelte';
	import Chart from '@svarness/ui/chart.svelte';
	import CheckView from '@svarness/ui/check-view.svelte';
	import CommandView from '@svarness/ui/command-view.svelte';
	import Details from '@svarness/ui/details.svelte';
	import Markdown from '@svarness/ui/markdown.svelte';
	import Progress from '@svarness/ui/progress.svelte';
	import SkillView from '@svarness/ui/skill-view.svelte';
	import Tree from '@svarness/ui/tree.svelte';
	import Usage from '@svarness/ui/usage.svelte';
	import WidgetView from '@svarness/ui/widget-view.svelte';
	import {
		css_code_colors,
		css_theme,
		unknown_directive_text,
		wrong_directive_kind_text,
	} from '@svarness/view';
	import ViewFrame from './directives/view-frame.svelte';
	import { web_primitives } from './primitives/index.ts';

	let {
		node,
		streaming = false,
	}: { node: MarkdownNode; streaming?: boolean } = $props();

	set_primitives(web_primitives());

	const name = $derived(String(node.attrs.name ?? ''));
	const spec = $derived(find_spec(name));
	const container = $derived(node.kind === 'directive_container');

	const checked = $derived.by(() => {
		if (!spec)
			return { ok: false, error: unknown_directive_text } as const;

		if (spec.kind !== (container ? 'container' : 'leaf')) {
			const marker = spec.kind === 'leaf' ? '::' : ':::';

			return {
				ok: false,
				error: wrong_directive_kind_text(spec.kind, marker, name),
			} as const;
		}

		return validate(
			name,
			node.attrs.args as Record<string, unknown> | undefined,
		);
	});
</script>

{#if checked.ok}
	{#if name === 'callout'}
		<Callout
			{node}
			args={checked.args}
			theme={css_code_colors}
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
			theme={css_code_colors}
			{streaming}
		/>
	{:else if name === 'usage'}
		<Usage args={checked.args} theme={css_theme} />
	{:else if name === 'change'}
		<ChangeView {node} args={checked.args} theme={css_code_colors} />
	{:else if name === 'check'}
		<CheckView {node} theme={css_theme} />
	{:else if name === 'command'}
		<CommandView {node} args={checked.args} theme={css_code_colors} />
	{:else if name === 'skill'}
		<SkillView args={checked.args} theme={css_theme} />
	{:else if name === 'widget'}
		<WidgetView {node} args={checked.args} theme={css_code_colors} />
	{:else if name === 'view'}
		<ViewFrame {node} args={checked.args} />
	{/if}
{:else if !spec?.internal}
	<p class="muted warn">
		⚠ ::{name}: {checked.error}
	</p>
	{#if container}
		<Markdown {node} theme={css_code_colors} {streaming} />
	{/if}
{/if}
