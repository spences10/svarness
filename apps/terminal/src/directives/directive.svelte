<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_primitives } from '@svarness/ui';
	import Markdown from '@svarness/ui/markdown.svelte';
	import { read_directive, type Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';
	import { component_for } from './registry.ts';

	let {
		node,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	set_primitives(terminal_primitives());

	const { name, spec, container, checked } = $derived(
		read_directive(node),
	);

	const Component = $derived(component_for(name));
</script>

{#if checked.ok && Component}
	<Component {node} args={checked.args} {theme} {streaming} />
{:else if !spec?.internal}
	<text flexShrink={0} fg={theme.muted} wrapMode="word"
		>{'⚠ ::' +
			name +
			': ' +
			(checked.ok ? 'no component' : checked.error)}</text
	>
	{#if container}
		<Markdown {node} {theme} {streaming} />
	{/if}
{/if}
