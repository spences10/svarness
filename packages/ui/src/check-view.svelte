<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		check_failed_text,
		check_passed_text,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';

	let { node, theme }: { node: MarkdownNode; theme: ThemeColors } =
		$props();

	const { Box, Text, Span } = get_primitives();

	const parts = reply_parts();

	const check = $derived(
		parts?.owns(node.id) ? parts.check() : undefined,
	);

	const passed = $derived(check?.exitCode === 0);
</script>

{#if check}
	<Box
		border={['left']}
		borderColor={passed ? theme.success : theme.danger}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<Text fg={passed ? theme.success : theme.danger}
			><Span bold
				>{passed ? check_passed_text : check_failed_text}</Span
			>
			<Span fg={theme.muted}
				>{check.command} · exit {check.exitCode ?? 'none'}</Span
			></Text
		>
		{#if !passed}<Text fg={theme.text} pre
				>{check.output || '(no output)'}</Text
			>{/if}
	</Box>
{/if}
