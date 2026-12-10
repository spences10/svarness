<script lang="ts">
	import type { ChangeStatus } from '@svarness/core';
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		change_label,
		clip_segments,
		diff_not_saved_text,
		diff_rows,
		is_created,
		path_language,
		token_color,
		type CodeColors,
	} from '@svarness/view';
	import { diff_lines, line_color } from '@svarness/view/diff';
	import { get_primitives } from './primitives.ts';
	import { reply_parts } from './reply-parts.ts';

	// What both apps hold of a change: the terminal the file's text before
	// and after (the diff is made here), the page the diff its server made.
	type Change = {
		path: string;
		status: ChangeStatus;
		error?: string;
		omitted?: boolean;
	} & (
		| { before: string | null; after: string }
		| { created: boolean; diff: readonly string[] }
	);

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: CodeColors } =
		$props();

	const { Box, Text, Span, text_room, text_width } = get_primitives();

	const room = text_room();

	const parts = reply_parts<Change>();

	const change = $derived(
		parts?.owns(node.id)
			? parts.changes()?.[Number(args.index)]
			: undefined,
	);

	const lines = $derived.by(() => {
		if (!change) return [];

		return 'diff' in change
			? change.diff
			: diff_lines(change.before ?? '', change.after);
	});

	const created = $derived.by(() => {
		if (!change) return false;

		return 'diff' in change ? change.created : is_created(change);
	});

	const added = $derived(
		lines.filter((l) => l.startsWith('+ ')).length,
	);

	const removed = $derived(
		lines.filter((l) => l.startsWith('- ')).length,
	);

	// The Inline diff setting, or what the page sets.
	const limit = $derived(parts?.diff_lines() ?? 12);

	// Longer code ends in an ellipsis where the app knows its room.
	const shown = $derived(
		diff_rows(
			lines.slice(0, limit),
			path_language(change?.path ?? ''),
		).map((row) => {
			const cells = room();

			return {
				marker: row.marker,
				segments:
					cells === undefined
						? row.segments
						: clip_segments(
								row.segments,
								Math.max(4, cells - text_width(row.marker)),
								text_width,
							),
			};
		}),
	);

	const color = $derived.by(() => {
		const status = change?.status;

		if (status === 'applied') return theme.success;

		if (status === 'pending' || status === 'applying')
			return theme.warning;

		if (status === 'declined' || status === 'reverted')
			return theme.muted;

		return theme.danger;
	});
</script>

{#if change}
	<Box
		marginTop={1}
		border={['left']}
		borderColor={color}
		paddingX={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<Text fg={color}
			><Span bold>{change_label(change.status, created)}</Span>
			<Span
				fg={change.status === 'reverted' ? theme.muted : theme.text}
				strike={change.status === 'reverted'}>{change.path}</Span
			>
			{#if !change.omitted && change.status !== 'reverted'}<Span
					fg={theme.success}>+{added}</Span
				>
				<Span fg={theme.danger}>−{removed}</Span>{/if}</Text
		>
		{#if change.error}<Text
				fg={theme.danger}
				content={change.error}
			/>{/if}
		{#if change.omitted}
			<Text fg={theme.muted} content={diff_not_saved_text} />
		{:else if change.status !== 'declined' && change.status !== 'reverted'}
			<Box flexShrink={0} scroll_x>
				{#each shown as row, i (i)}
					<Text fg={theme.text} pre
						><Span fg={line_color(row.marker || lines[i], theme)}
							>{row.marker}</Span
						>{#each row.segments as segment, j (j)}<Span
								fg={token_color(segment.token, theme)}
								>{segment.text}</Span
							>{/each}</Text
					>
				{/each}
			</Box>
			{#if lines.length > shown.length}<Text
					fg={theme.muted}
					content={`… ${lines.length - shown.length} more lines`}
				/>{/if}
		{/if}
	</Box>
{/if}
