<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { CommandRun } from '@svarness/domain';
	import {
		clip_segments,
		clip_unbroken,
		command_tone,
		flip,
		is_open,
		output_summary,
		output_tail,
		output_toggle,
		source_output,
		source_rows,
		token_style,
		type CodeColors,
		type SourceRow,
	} from '@svarness/presentation';
	import Code from './code.svelte';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';
	import { reveal_rows } from './reveal-rows.svelte.ts';

	let {
		args,
		theme,
		direct,
		max_lines,
	}: {
		args?: DirectiveArgs;
		theme: CodeColors;
		direct?: CommandRun;
		max_lines?: number;
	} = $props();

	const { Box, Text, Span, text_room, text_width } = get_primitives();
	const parts = reply_parts();
	const room = text_room();
	const run = $derived(direct ?? parts?.command(Number(args?.index)));
	const open = $derived(!!run && is_open(run));

	const tail = $derived(
		output_tail(
			run?.output ?? '',
			max_lines ?? parts?.diff_lines() ?? 12,
		),
	);

	const reveal = reveal_rows(
		() => open,
		() => tail.lines.length,
	);

	const count = $derived(reveal());

	// Highlight the full file once, not once per frame of the reveal.
	const highlighted = $derived.by(() => {
		if (!run) return;
		const source = source_output(run);

		if (source)
			return source_rows(run.output, source).slice(tail.hidden);
	});

	function segments(row: SourceRow) {
		// Tool results can be a single line of JSON. Wrap it rather than
		// clipping everything after the first few fields.
		if (run?.tool) return row.segments;
		const width = Math.max(4, room() - text_width(row.gutter));

		return clip_segments(row.segments, width, text_width);
	}

	const plain = $derived.by(() => {
		const cells = room();

		return tail.lines.map((line) =>
			clip_unbroken(line, cells, text_width),
		);
	});
</script>

{#if run}
	{@const color = theme[command_tone(run)]}
	<Box
		border={['left']}
		borderColor={color}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<Text
			fg={color}
			pre={open}
			wrap={open}
			content={output_toggle(run, open, room())}
			onclick={() => flip(run)}
		/>
		{#if run.error || count}
			<Box flexShrink={0} ontextclick={() => flip(run)}>
				{#if run.error}<Text
						fg={theme.danger}
						content={run.error}
					/>{/if}
				{#if count}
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
								{#each highlighted.slice(0, count) as row, i (i)}
									<Text fg={theme.text} pre wrap={!!run.tool}
										><Span fg={theme.muted}>{row.gutter}</Span
										>{#each segments(row) as segment, j (j)}<Span
												{...token_style(segment.token, theme)}
												>{segment.text}</Span
											>{/each}</Text
									>
								{/each}
							{:else}
								<Text
									fg={theme.text}
									pre
									content={plain.slice(0, count).join('\n')}
								/>
							{/if}
						</Box>
					{/if}
				{/if}
			</Box>
		{/if}
	</Box>
{/if}
