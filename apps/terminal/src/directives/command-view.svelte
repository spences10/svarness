<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		command_detail,
		command_label,
		command_tone,
		output_tail,
		source_output,
		source_rows,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import {
		fit_command,
		flip,
		is_open,
		live_lines,
		output_toggle,
	} from '../command-fold.svelte.ts';
	import CodeRow from '../code-row.svelte';
	import { clip_unbroken } from '../markdown-text.ts';
	import { text_room, use_dimensions } from '../dimensions.ts';
	import { reply_parts } from './context.ts';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	const parts = reply_parts();
	const dimensions = use_dimensions();

	const run = $derived(
		parts?.owns(node.id)
			? parts.command(Number(args.index))
			: undefined,
	);

	const color = $derived(
		run ? theme[command_tone(run)] : theme.muted,
	);

	const width = $derived(text_room(dimensions));

	const open = $derived(run ? is_open(run) : false);

	// A running command shows its last few lines until it is opened.
	const live = $derived(run?.status === 'running' && !open);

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

	const rows = $derived(
		run && source
			? source_rows(run.output, source).slice(tail.hidden)
			: [],
	);
</script>

<!-- A pending command is shown in the review panel until it is decided. -->
{#if run && run.status !== 'pending'}
	<box
		marginTop={1}
		border={['left']}
		borderColor={color}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<text fg={color}
			><b>{command_label(run)}</b>
			<span fg={theme.text}
				>{run.tool ? '' : '$ '}{open
					? run.command
					: fit_command(run, width)}</span
			>
			<span fg={theme.muted}>{command_detail(run)}</span></text
		>
		{#if run.error}<text fg={theme.danger} content={run.error}
			></text>{/if}
		{#if run.output}<text
				fg={theme.muted}
				content={output_toggle(run, open)}
				selectable={false}
				onMouseDown={(e) => {
					if (e.button === MouseButton.LEFT) flip(run);
				}}
			></text>{/if}
		{#if shown && tail.hidden}<text fg={theme.muted}
				>… {tail.hidden} earlier lines</text
			>{/if}
		{#if shown && source && rows.length}
			{#each rows as row, i (i)}<CodeRow
					segments={row.segments}
					{theme}
					{width}
					gutter={row.gutter}
				/>{/each}
		{:else if shown && tail.lines.length}<text
				fg={theme.text}
				whiteSpace="pre"
				content={tail.lines
					.map((line) => clip_unbroken(line, width))
					.join('\n')}
			></text>{/if}
	</box>
{/if}
