<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import CheckOutput from './check-output.svelte';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply/parts.ts';

	let { theme }: { theme: ThemeColors } = $props();

	const { Box } = get_primitives();
	const parts = reply_parts();
	const check = $derived(parts?.check());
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
