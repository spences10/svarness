<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		clip_segments,
		clip_unbroken,
		command_detail,
		command_label,
		command_line,
		command_tone,
		fit_command,
		flip,
		is_open,
		output_tail,
		output_toggle,
		source_output,
		source_rows,
		token_style,
		type CodeColors,
		type SourceRow,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';

	let { args, theme }: { args: DirectiveArgs; theme: CodeColors } =
		$props();

	const { Box, Text, Span, text_room, text_width } = get_primitives();
	const parts = reply_parts();
	const room = text_room();
	const run = $derived(parts?.command(Number(args.index)));

	// The browser scrolls wide lines; the terminal clips to the card.
	function segments(row: SourceRow) {
		const cells = room();

		if (cells === undefined) return row.segments;
		const width = Math.max(4, cells - text_width(row.gutter));

		return clip_segments(row.segments, width, text_width);
	}

	function plain(lines: string[]) {
		const cells = room();

		if (cells === undefined) return lines.join('\n');

		return lines
			.map((line) => clip_unbroken(line, cells, text_width))
			.join('\n');
	}
</script>

{#if run}
	{@const color = theme[command_tone(run)]}
	{@const open = is_open(run)}
	<Box
		marginTop={1}
		border={['left']}
		borderColor={color}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		{@const live = run.status === 'running'}
		{#if !live || open}
			<Box flexShrink={0} scroll_x>
				<Text fg={color} pre={open} wrap={open}
					><Span bold>{command_label(run)}</Span>
					<Span fg={theme.text}
						>{open
							? command_line(run)
							: fit_command(run, room())}</Span
					>
					<Span fg={theme.muted}>{command_detail(run)}</Span></Text
				>
			</Box>
		{/if}
		{#if run.error}<Text fg={theme.danger} content={run.error} />{/if}
		{#if live || run.output}
			<Text
				fg={live && !open ? color : theme.muted}
				content={output_toggle(run, open, room())}
				expanded={open}
				onclick={() => flip(run)}
			/>
			{#if open && run.output}
				{@const tail = output_tail(
					run.output,
					parts?.diff_lines() ?? 12,
				)}
				{@const source = source_output(run)}
				{#if tail.hidden}
					<Text
						fg={theme.muted}
						content={`… ${tail.hidden} earlier lines`}
					/>
				{/if}
				<Box flexShrink={0} scroll_x>
					{#if source}
						<!-- Highlight the whole file before taking its tail so comments still colour. -->
						{#each source_rows(run.output, source).slice(tail.hidden) as row, i (i)}
							<Text fg={theme.text} pre
								><Span fg={theme.muted}>{row.gutter}</Span
								>{#each segments(row) as segment, j (j)}<Span
										{...token_style(segment.token, theme)}
										>{segment.text}</Span
									>{/each}</Text
							>
						{/each}
					{:else}
						<Text fg={theme.text} pre content={plain(tail.lines)} />
					{/if}
				</Box>
			{/if}
		{/if}
	</Box>
{/if}
