<script lang="ts">
	import type { ImageArea } from '@svarness/domain';
	import {
		cap_message,
		more_lines_hint,
		more_lines_text,
		user_markdown,
		type CodeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import Markdown from './markdown.svelte';

	let {
		text,
		theme,
		width,
		area = 'transcript',
		open = false,
		max_lines = Infinity,
	}: {
		text: string;
		theme: CodeColors;
		width?: number;
		area?: ImageArea;
		open?: boolean;
		max_lines?: number;
	} = $props();

	const capped = $derived(cap_message(text, max_lines));
</script>

{#snippet body(source: string)}
	{const node = $derived(user_markdown(source))}
	<Markdown {node} {theme} {width} {area} fg={theme.user} user />
{/snippet}

{@render body(capped.head)}
{#if capped.hidden}
	<ActivityRow {theme} {open} inline large tone="muted">
		{#snippet label(shown)}
			{more_lines_text(capped.hidden)}{shown ? '' : more_lines_hint}
		{/snippet}
		{@render body(capped.rest)}
	</ActivityRow>
{/if}
