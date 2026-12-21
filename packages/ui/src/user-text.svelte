<script lang="ts">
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
		open = false,
		max_lines = Infinity,
	}: {
		text: string;
		theme: CodeColors;
		width?: number;
		open?: boolean;
		max_lines?: number;
	} = $props();

	const capped = $derived(cap_message(text, max_lines));
</script>

{#snippet body(source: string)}
	{const node = $derived(user_markdown(source))}
	<Markdown {node} {theme} {width} fg={theme.user} user />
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
