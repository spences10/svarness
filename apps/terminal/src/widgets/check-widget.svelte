<script lang="ts">
	import {
		check_failed_text,
		check_passed_text,
	} from '@svarness/view';
	import type { WidgetValue } from '@svarness/core';
	import type { Theme } from '@svarness/view';

	let { value, theme }: { value: WidgetValue; theme: Theme } =
		$props();

	const data = $derived(
		value.data as
			| {
					command: string;
					exit_code: number | null;
					output: string;
					ran_at: number;
			  }
			| undefined,
	);

	const passed = $derived(data?.exit_code === 0);
</script>

{#if data}
	<text fg={passed ? theme.success : theme.danger}
		><b>{passed ? check_passed_text : check_failed_text}</b>
		<span fg={theme.muted}
			>{data.command} · exit {data.exit_code ?? 'none'}</span
		></text
	>
	{#if data.output}<text fg={theme.text} content={data.output}
		></text>{/if}
{:else}
	<text fg={theme.warning}>{value.text}</text>
{/if}
