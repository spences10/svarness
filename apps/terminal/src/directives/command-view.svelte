<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		command_detail,
		command_label,
		command_tone,
		output_tail,
		type Theme,
	} from '@svarness/view';
	import { TerminalDimensions } from 'opentui-svelte';
	import { clip_unbroken } from '../markdown-text';
	import { reply_parts } from './context';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	const parts = reply_parts();
	const dimensions = new TerminalDimensions();

	const run = $derived(
		parts?.owns(node.id)
			? parts.command(Number(args.index))
			: undefined,
	);

	const color = $derived(
		run ? theme[command_tone(run)] : theme.muted,
	);

	// The output follows the Inline diff setting; it grows as it arrives.
	const tail = $derived(
		run
			? output_tail(run.output, parts?.diff_lines() ?? 12)
			: { lines: [], hidden: 0 },
	);

	const width = $derived(Math.max(10, dimensions.width - 9));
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
			<span fg={theme.text}>$ {run.command}</span>
			<span fg={theme.muted}>{command_detail(run)}</span></text
		>
		{#if run.error}<text fg={theme.danger} content={run.error}
			></text>{/if}
		{#if tail.hidden}<text fg={theme.muted}
				>… {tail.hidden} earlier lines</text
			>{/if}
		{#if tail.lines.length}<text
				fg={theme.text}
				whiteSpace="pre"
				content={tail.lines
					.map((line) => clip_unbroken(line, width))
					.join('\n')}
			></text>{/if}
	</box>
{/if}
