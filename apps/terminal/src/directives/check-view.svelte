<script lang="ts">
	import {
		check_failed_text,
		check_passed_text,
	} from '@svarness/view';
	import type { MarkdownNode } from '@svarness/markdown';
	import type { Theme } from '@svarness/view';
	import { reply_parts } from './context.ts';

	let { node, theme }: { node: MarkdownNode; theme: Theme } =
		$props();

	const parts = reply_parts();

	const check = $derived(
		parts?.owns(node.id) ? parts.check() : undefined,
	);

	const passed = $derived(check?.exitCode === 0);
</script>

{#if check}
	<box
		border={['left']}
		borderColor={passed ? theme.success : theme.danger}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<text fg={passed ? theme.success : theme.danger}
			><b>{passed ? check_passed_text : check_failed_text}</b>
			<span fg={theme.muted}
				>{check.command} · exit {check.exitCode ?? 'none'}</span
			></text
		>
		{#if !passed}<text
				fg={theme.text}
				content={check.output || '(no output)'}
			></text>{/if}
	</box>
{/if}
