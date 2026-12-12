<script lang="ts">
	import {
		check_heading,
		clip_segments,
		output_tail,
		type ThemeColors,
	} from '@svarness/view';
	import ClickRow from './click-row.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		command,
		exit_code,
		output,
		theme,
		compact = false,
		open = false,
		width,
	}: {
		command: string;
		exit_code: number | null;
		output: string;
		theme: ThemeColors;
		compact?: boolean;
		open?: boolean;
		width?: number;
	} = $props();

	const { Box, Text, Span, text_width, text_room } = get_primitives();
	const room = text_room();
	const cells = $derived(width ?? room() ?? 100);
	const passed = $derived(exit_code === 0);
	const fg = $derived(passed ? theme.success : theme.danger);
	const heading = $derived(check_heading(exit_code));

	const clip = (text: string, space: number) =>
		clip_segments([{ text }], Math.max(1, space), text_width)
			.map((s) => s.text)
			.join('');

	// Leave room for the chevron, verdict and exit even on a narrow pin.
	const brief = $derived(
		clip(command, cells - text_width(heading) - 5),
	);

	// Ignore a closing newline when deciding whether there is more to show.
	const log = $derived(output.replace(/\r?\n$/, ''));

	const preview_lines = 3;

	const preview = $derived(
		passed
			? ''
			: output_tail(log.trimEnd(), preview_lines)
					.lines.map((line) => clip(line, cells))
					.join('\n'),
	);

	const foldable = $derived(
		compact && (brief !== command || preview !== log),
	);

	let flipped = $state(false);
	const shown = $derived(!foldable || open !== flipped);
	const body = $derived(shown ? output : preview);
</script>

{#if foldable}
	<ClickRow
		{theme}
		{fg}
		{open}
		brief
		bind:flipped
		summary={`${heading} · ${shown ? command : brief}`}
	/>
{:else}
	<Text {fg} wrap
		><Span bold>{heading}</Span>
		<Span fg={theme.muted}>· {command}</Span></Text
	>
{/if}
{#if body || !passed}
	<Box
		flexShrink={0}
		ontextclick={foldable ? () => (flipped = !flipped) : undefined}
	>
		<Text pre wrap fg={theme.text} content={body || '(no output)'} />
	</Box>
{/if}
