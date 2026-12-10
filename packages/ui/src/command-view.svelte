<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		clip_segments,
		clip_unbroken,
		command_detail,
		command_label,
		command_one_line,
		command_tone,
		fit_command,
		flip,
		is_open,
		live_lines,
		output_tail,
		output_toggle,
		source_output,
		source_rows,
		token_color,
		type CodeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: CodeColors } =
		$props();

	const { Box, Text, Span, text_room, text_width } = get_primitives();

	const parts = reply_parts();
	const room = text_room();

	const run = $derived(
		parts?.owns(node.id)
			? parts.command(Number(args.index))
			: undefined,
	);

	const color = $derived(
		run ? theme[command_tone(run)] : theme.muted,
	);

	const open = $derived(run ? is_open(run) : false);

	// A running command shows its last few lines until it is opened.
	const live = $derived(run?.status === 'running' && !open);

	// Closed, the command is cut to one line with an ellipsis where the app
	// knows its room; the page has none and scrolls the line.
	const line = $derived.by(() => {
		if (!run) return '';

		if (open) return run.command;

		const cells = room();

		return cells === undefined
			? command_one_line(run.command)
			: fit_command(run, cells);
	});

	// Open, the output follows the Inline diff setting and grows as it
	// arrives.
	const tail = $derived(
		run
			? output_tail(
					run.output,
					live ? live_lines : (parts?.diff_lines() ?? 12),
				)
			: { lines: [], hidden: 0 },
	);

	const shown = $derived(open || live);

	// Output that is one source file, coloured by its language: the same
	// last lines, cut from the whole text so comments still colour.
	const source = $derived(run ? source_output(run) : undefined);

	// Longer lines are cut to the room, where the app knows it.
	const rows = $derived.by(() => {
		if (!run || !source) return [];

		const cells = room();

		return source_rows(run.output, source)
			.slice(tail.hidden)
			.map((row) => ({
				gutter: row.gutter,
				segments:
					cells === undefined
						? row.segments
						: clip_segments(
								row.segments,
								Math.max(4, cells - text_width(row.gutter)),
								text_width,
							),
			}));
	});

	const output = $derived.by(() => {
		const cells = room();

		return (
			cells === undefined
				? tail.lines
				: tail.lines.map((l) => clip_unbroken(l, cells, text_width))
		).join('\n');
	});
</script>

{#if run}
	<Box
		marginTop={1}
		border={['left']}
		borderColor={color}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<Box flexShrink={0} scroll_x>
			<Text fg={color} pre={open} wrap={open}
				><Span bold>{command_label(run)}</Span>
				<Span fg={theme.text}>{run.tool ? '' : '$ '}{line}</Span>
				<Span fg={theme.muted}>{command_detail(run)}</Span></Text
			>
		</Box>
		{#if run.error}<Text fg={theme.danger} content={run.error} />{/if}
		{#if run.output}<Text
				fg={theme.muted}
				content={output_toggle(run, open)}
				expanded={open}
				onclick={() => flip(run)}
			/>{/if}
		{#if shown && tail.hidden}<Text
				fg={theme.muted}
				content={`… ${tail.hidden} earlier lines`}
			/>{/if}
		<Box flexShrink={0} scroll_x>
			{#if shown && source && rows.length}
				{#each rows as row, i (i)}
					<Text fg={theme.text} pre
						><Span fg={theme.muted}>{row.gutter}</Span
						>{#each row.segments as segment, j (j)}<Span
								fg={token_color(segment.token, theme)}
								>{segment.text}</Span
							>{/each}</Text
					>
				{/each}
			{:else if shown && tail.lines.length}
				<Text fg={theme.text} pre content={output} />
			{/if}
		</Box>
	</Box>
{/if}
