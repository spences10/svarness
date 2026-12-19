<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		change_label,
		diff_not_saved_text,
		diff_rows,
		is_created,
		path_language,
		type CodeColors,
	} from '@svarness/presentation';
	import {
		diff_lines,
		line_color,
	} from '@svarness/presentation/diff';
	import ClickRow from './click-row.svelte';
	import CodeText from './code-text.svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';
	import { reply_parts } from './reply/parts.ts';

	let { args, theme }: { args: DirectiveArgs; theme: CodeColors } =
		$props();

	const { Box, Text, Span, text_room } = get_primitives();
	const room = text_room();
	const parts = reply_parts();
	const change = $derived(parts?.changes()?.[Number(args.index)]);

	const lines = $derived(
		change ? diff_lines(change.before ?? '', change.after) : [],
	);

	const added = $derived(
		lines.filter((l) => l.startsWith('+ ')).length,
	);

	const removed = $derived(
		lines.filter((l) => l.startsWith('- ')).length,
	);

	const limit = $derived(parts?.diff_lines() ?? 12);

	const foldable = $derived(
		parts?.compact?.() &&
			(change?.status === 'applying' ||
				change?.status === 'applied') &&
			!change.error &&
			!change.omitted &&
			lines.length > 0,
	);

	const shown = $derived(
		diff_rows(
			lines.slice(0, limit),
			path_language(change?.path ?? ''),
		),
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
	<Box {...bordered_frame(color, theme)}>
		<ClickRow
			{theme}
			open={parts?.open?.()}
			foldable={!!foldable}
			brief
		>
			{#snippet header(_, onclick, marker)}
				<Text fg={color} {onclick}>
					{marker}<Span bold>
						{change_label(change.status, is_created(change))}
					</Span>
					<Span
						fg={change.status === 'reverted'
							? theme.muted
							: theme.text}
						strike={change.status === 'reverted'}
					>
						{change.path}
					</Span>
					{#if !change.omitted && change.status !== 'reverted'}<Span
							fg={theme.success}
						>
							+{added}
						</Span>
						<Span fg={theme.danger}>−{removed}</Span>{/if}
				</Text>
				{#if change.error}<Text
						fg={theme.danger}
						content={change.error}
					/>{/if}
			{/snippet}
			{#if change.omitted}
				<Text fg={theme.muted} content={diff_not_saved_text} />
			{:else if change.status !== 'declined' && change.status !== 'reverted'}
				{#each shown as row, i (i)}
					<CodeText
						{theme}
						gutter={row.marker}
						gutter_color={line_color(row.marker || lines[i], theme)}
						segments={row.segments}
						width={room()}
					/>
				{/each}
				{#if lines.length > shown.length}<Text
						fg={theme.muted}
						content={`… ${lines.length - shown.length} more lines`}
					/>{/if}
			{/if}
		</ClickRow>
	</Box>
{/if}
