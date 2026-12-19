<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		command_tone,
		flip,
		is_open,
		output_summary,
		output_tail,
		output_toggle,
		source_output,
		source_rows,
		type CodeColors,
	} from '@svarness/presentation';
	import ClickRow from '../click-row.svelte';
	import CodeText from '../code-text.svelte';
	import Code from '../code.svelte';
	import LogText from '../log-text.svelte';
	import { bordered_frame, get_primitives } from '../primitives.ts';
	import { reply_parts } from '../reply/parts.ts';

	let { args, theme }: { args: DirectiveArgs; theme: CodeColors } =
		$props();

	const { Box, Text, text_room, text_width } = get_primitives();
	const parts = reply_parts();
	const room = text_room();
	const run = $derived(parts?.command(Number(args.index)));
	const open = $derived(!!run && is_open(run));

	const tail = $derived(
		output_tail(run?.output ?? '', parts?.diff_lines() ?? 12),
	);

	const highlighted = $derived.by(() => {
		if (!run) return;
		const source = source_output(run);

		if (source)
			return source_rows(run.output, source).slice(tail.hidden);
	});
</script>

{#if run}
	{@const color = theme[command_tone(run)]}
	<Box {...bordered_frame(color, theme)}>
		<ClickRow
			{theme}
			{open}
			brief
			click_body
			lead={run.script ? 0 : 1 + Number(!!tail.hidden)}
			ontoggle={() => flip(run)}
		>
			{#snippet header(shown, onclick)}
				<Text
					fg={color}
					pre={shown}
					wrap={shown}
					content={output_toggle(run, shown, room())}
					{onclick}
				/>
				{#if run.error}
					<Box flexShrink={0} ontextclick={onclick}>
						<Text fg={theme.danger} content={run.error} />
					</Box>
				{/if}
			{/snippet}
			{#if run.script}
				<Code code={run.script} info="javascript" {theme} />
			{/if}
			<Text fg={theme.muted} content={output_summary(run)} />
			{#if tail.hidden}
				<Text
					fg={theme.muted}
					content={`… ${tail.hidden} earlier lines`}
				/>
			{/if}
			{#if run.output}
				<Box flexShrink={0}>
					{#if highlighted}
						{#each highlighted as row, i (i)}
							<CodeText
								{theme}
								{...row}
								width={room()}
								wrap={!!run.tool}
							/>
						{/each}
					{:else}
						<LogText
							body={tail.body(theme, room(), text_width)}
							{theme}
						/>
					{/if}
				</Box>
			{/if}
		</ClickRow>
	</Box>
{/if}
