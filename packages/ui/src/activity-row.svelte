<script lang="ts">
	import {
		disclosure_marker,
		type ActivityContent,
		type ThemeColors,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';
	import {
		full_duration_rows,
		reveal_rows,
	} from './reveal-rows.svelte.ts';
	import StyledText from './styled-text.svelte';

	let {
		theme,
		tone = 'accent',
		inline = false,
		summary,
		brief = summary === undefined,
		large = false,
		pre = false,
		header,
		label,
		heading,
		error,
		children,
		lines,
		collapsed,
		lead = 0,
		open = false,
		foldable = true,
		ontoggle,
		click_body = !inline,
	}: Partial<ActivityContent> & {
		theme: ThemeColors;
		tone?: keyof ThemeColors;
		inline?: boolean;
		summary?: string;
		brief?: boolean;
		large?: boolean;
		pre?: boolean;
		header?: Snippet<[shown: boolean]>;
		label?: Snippet<[shown: boolean, marker: string]>;
		error?: string;
		children?: Snippet;
		collapsed?: Snippet;
		lead?: number;
		open?: boolean;
		foldable?: boolean;
		ontoggle?: () => void;
		click_body?: boolean;
	} = $props();

	const { Box, Text, Span } = get_primitives();
	const color = $derived(theme[tone]);
	const details = $derived(!!(lines || children));
	const can_fold = $derived(details && foldable);
	let flipped = $state(false);
	const shown = $derived(!can_fold || open !== flipped);

	const marker = $derived(
		can_fold ? disclosure_marker(shown, large) : '',
	);

	function toggle() {
		if (ontoggle) ontoggle();
		else flipped = !flipped;
	}

	let height = $state(full_duration_rows);
	let preview_height = $state(0);
	const base = $derived(collapsed ? preview_height : lead);

	const reveal = reveal_rows(
		() => shown,
		() => Math.max(1, height - base),
	);

	const count = $derived(details ? reveal() : 0);
	const onclick = $derived(can_fold ? toggle : undefined);
</script>

{#snippet row()}
	{#if header}
		{@render header(shown)}
	{:else}
		<StyledText
			{theme}
			{onclick}
			fg={color}
			pre={pre && shown}
			wrap={pre ? shown : brief || !!label}
			spans={[{ text: marker }, ...(heading?.(shown, marker) ?? [])]}
		>
			{#if label}{@render label(
					shown,
					marker,
				)}{:else if summary}{summary}{#if !brief && can_fold}<Span
						fg={theme.muted}
					>
						{shown ? ' (click to collapse)' : ' (click to expand)'}
					</Span>{/if}{/if}
		</StyledText>
	{/if}
	{#if error}
		<Box flexShrink={0} ontextclick={onclick}>
			<Text fg={theme.danger} content={error} />
		</Box>
	{/if}
	{#if count}
		<Box
			flexShrink={0}
			height={count + base < height ? count + base : undefined}
			overflow="hidden"
			ontextclick={click_body ? onclick : undefined}
		>
			<Box
				flexShrink={0}
				on_height={(rows) => (height = rows)}
				border={brief ? false : ['left']}
				borderColor={brief ? undefined : theme.border}
				paddingLeft={brief ? 0 : 1}
			>
				{#if lines}
					{#each lines() as line, i (i)}
						<StyledText {...line} />
					{/each}
				{:else}
					{@render children?.()}
				{/if}
			</Box>
		</Box>
	{:else if collapsed}
		<Box
			flexShrink={0}
			on_height={(rows) => (preview_height = rows)}
			ontextclick={click_body ? onclick : undefined}
		>
			{@render collapsed()}
		</Box>
	{/if}
{/snippet}

{#if inline}
	{@render row()}
{:else}
	<Box {...bordered_frame(color, theme)}>
		{@render row()}
	</Box>
{/if}
