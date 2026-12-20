<script lang="ts">
	import {
		check_heading,
		check_log,
		clip_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import ClickRow from '../click-row.svelte';
	import LogText from '../log-text.svelte';
	import { get_primitives } from '../primitives.ts';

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

	const brief = $derived(
		clip_text(
			command,
			Math.max(1, cells - text_width(heading) - 5),
			text_width,
		),
	);

	const log = $derived(check_log(output, theme));

	const preview = $derived(
		passed ? undefined : log.preview(Math.max(1, cells), text_width),
	);

	const foldable = $derived(
		compact &&
			(brief !== command ||
				(preview?.text ?? '') !==
					log.full.text.replace(/\r?\n$/, '')),
	);
</script>

{#snippet output_text(body: typeof log.full)}
	{#if body.text || !passed}
		<LogText {body} {theme} wrap empty="(no output)" />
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
			<Text {fg} wrap>
				<Span bold>{heading}</Span>
				<Span fg={theme.muted}>· {command}</Span>
			</Text>
		{/if}
	{/snippet}
	{@render output_text(log.full)}
</ClickRow>
