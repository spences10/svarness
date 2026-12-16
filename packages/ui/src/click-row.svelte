<script lang="ts">
	import {
		disclosure_marker,
		type ThemeColors,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';
	import {
		full_duration_rows,
		reveal_rows,
	} from './reveal-rows.svelte.ts';

	let {
		summary,
		theme,
		fg,
		open = false,
		brief = false,
		foldable = true,
		ontoggle,
		click_body = false,
		lead = 0,
		header,
		collapsed,
		children,
	}: {
		summary?: string;
		theme: ThemeColors;
		fg?: string;
		open?: boolean;
		// Activity rows have no hint or inset.
		brief?: boolean;
		foldable?: boolean;
		// Commands also toggle via Ctrl+O, so their run owns the state.
		ontoggle?: () => void;
		click_body?: boolean;
		// Show any output labels along with the first line of content.
		lead?: number;
		header?: Snippet<[boolean, (() => void) | undefined, string]>;
		collapsed?: Snippet;
		children: Snippet;
	} = $props();

	const { Box, Text, Span } = get_primitives();
	let flipped = $state(false);
	const shown = $derived(!foldable || open !== flipped);
	const marker = $derived(foldable ? disclosure_marker(shown) : '');

	function toggle() {
		if (ontoggle) ontoggle();
		else flipped = !flipped;
	}

	// Measure the laid-out body, including wrapped text and nested rows.
	// Only the outer box is clipped; closed rows don't keep a hidden tree.
	let height = $state(full_duration_rows);
	let preview_height = $state(0);
	const base = $derived(collapsed ? preview_height : lead);

	const reveal = reveal_rows(
		() => shown,
		() => Math.max(1, height - base),
	);

	const count = $derived(reveal());
	const onclick = $derived(foldable ? toggle : undefined);
</script>

{#if header}
	{@render header(shown, onclick, marker)}
{:else}
	<Text fg={fg ?? theme.accent} {onclick} wrap={brief}
		>{marker}{summary}{#if !brief}<Span fg={theme.muted}
				>{shown ? ' (click to collapse)' : ' (click to expand)'}</Span
			>{/if}</Text
	>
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
			{@render children()}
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
