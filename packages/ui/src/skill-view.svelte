<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		skill_loaded_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import { get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Span } = get_primitives();
</script>

<ActivityRow item="skill" {theme}>
	{#snippet label()}
		<Span bold>{skill_loaded_text}</Span>
		<Span fg={theme.muted}>{String(args.name ?? '')}</Span>
	{/snippet}
</ActivityRow>
