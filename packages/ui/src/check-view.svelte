<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import type { ThemeColors } from '@svarness/view';
	import CheckOutput from './check-output.svelte';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';

	let { node, theme }: { node: MarkdownNode; theme: ThemeColors } =
		$props();

	const { Box } = get_primitives();
	const parts = reply_parts();

	const check = $derived(
		parts?.owns(node.id) ? parts.check() : undefined,
	);
</script>

{#if check}
	<Box
		border={['left']}
		borderColor={check.exitCode === 0 ? theme.success : theme.danger}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<CheckOutput
			{theme}
			command={check.command}
			exit_code={check.exitCode}
			output={check.output}
			compact={parts?.compact?.()}
			open={parts?.open?.()}
		/>
	</Box>
{/if}
