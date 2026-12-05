<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import Markdown from '../Markdown.svelte';
	import type { Theme } from '../theme';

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

	const kind = $derived(String(args.kind));
	const color = $derived(
		{
			info: theme.accent,
			tip: theme.success,
			warning: theme.warning,
			danger: theme.danger,
		}[kind] ?? theme.accent,
	);
	const label = $derived(
		{
			info: 'Info',
			tip: 'Tip',
			warning: 'Warning',
			danger: 'Danger',
		}[kind],
	);
</script>

<box
	flexShrink={0}
	border={['left']}
	borderColor={color}
	paddingX={1}
	backgroundColor={theme.surface}
>
	<text fg={color} flexShrink={0}><b>{label}</b></text>
	<Markdown {node} {theme} {streaming} gap={1} />
</box>
