<script lang="ts">
	import {
		check_heading,
		check_log,
		clip_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import ActivityRow from '../activity-row.svelte';
	import { get_primitives } from '../primitives.ts';
	import { reply_fold, reply_parts } from '../reply/parts.ts';
	import StyledText from '../styled-text.svelte';

	let {
		command,
		exit_code,
		output,
		theme,
		inline = false,
		width,
	}: {
		command: string;
		exit_code: number | null;
		output: string;
		theme: ThemeColors;
		inline?: boolean;
		width?: number;
	} = $props();

	const { Span, text_width, text_room } = get_primitives();
	const room = text_room();
	const parts = reply_parts();
	const cells = $derived(width ?? room());
	const passed = $derived(exit_code === 0);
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
		brief !== command ||
			(preview?.text ?? '') !== log.full.text.replace(/\r?\n$/, ''),
	);
</script>

{#snippet output_text(body: typeof log.full)}
	{#if body.text || !passed}
		<StyledText {body} {theme} wrap empty="(no output)" />
	{/if}
{/snippet}

{#snippet collapsed()}
	{#if preview}{@render output_text(preview)}{/if}
{/snippet}

<ActivityRow
	{theme}
	{inline}
	click_body
	{...reply_fold(parts, foldable)}
	tone={passed ? 'success' : 'danger'}
	collapsed={preview ? collapsed : undefined}
>
	{#snippet label(shown, marker)}
		{#if marker}
			{heading} · {shown ? command : brief}
		{:else}
			<Span bold>{heading}</Span>
			<Span fg={theme.muted}>· {command}</Span>
		{/if}
	{/snippet}
	{@render output_text(log.full)}
</ActivityRow>
