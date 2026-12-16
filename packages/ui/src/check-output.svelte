<script lang="ts">
	import {
		check_heading,
		check_log,
		clip_segments,
		type ThemeColors,
	} from '@svarness/presentation';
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

	const { Text, Span, text_width, text_room } = get_primitives();
	const room = text_room();
	const cells = $derived(width ?? room());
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

	const log = $derived(check_log(output, theme));

	const preview = $derived(
		passed ? undefined : log.preview(Math.max(1, cells), text_width),
	);

	// Ignore a closing newline when deciding whether there is more to show.
	const foldable = $derived(
		compact &&
			(brief !== command ||
				(preview?.text ?? '') !==
					log.full.text.replace(/\r?\n$/, '')),
	);
</script>

{#snippet output_text(body: typeof log.full)}
	{#if body.text || !passed}
		{#if body.spans.length}
			<Text pre wrap fg={theme.text}
				>{#each body.spans as span, i (i)}<Span {...span.style}
						>{span.text}</Span
					>{/each}</Text
			>
		{:else}
			<Text
				pre
				wrap
				fg={theme.text}
				content={body.text || '(no output)'}
			/>
		{/if}
	{/if}
{/snippet}

{#snippet collapsed()}
	{#if preview}{@render output_text(preview)}{/if}
{/snippet}

<ClickRow
	{theme}
	{open}
	{foldable}
	brief
	click_body
	collapsed={preview ? collapsed : undefined}
>
	{#snippet header(shown, onclick, marker)}
		{#if foldable}
			<Text
				{fg}
				{onclick}
				wrap
				content={`${marker}${heading} · ${shown ? command : brief}`}
			/>
		{:else}
			<Text {fg} wrap
				><Span bold>{heading}</Span>
				<Span fg={theme.muted}>· {command}</Span></Text
			>
		{/if}
	{/snippet}
	{@render output_text(log.full)}
</ClickRow>
