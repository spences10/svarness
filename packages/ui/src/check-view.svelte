<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import CheckOutput from './check-output.svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';
	import { reply_parts } from './reply/parts.ts';

	let { theme }: { theme: ThemeColors } = $props();

	const { Box } = get_primitives();
	const parts = reply_parts();
	const check = $derived(parts?.check());
</script>

{#if check}
	{@const color = check.exitCode === 0 ? theme.success : theme.danger}
	<Box {...bordered_frame(color, theme)}>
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
