<script lang="ts">
	import type { GitPart } from '@svarness/app/composer/git';
	import { name_label } from '@svarness/app/status';
	import type { Theme } from '@svarness/presentation';
	import { parseColor, StyledText } from 'opentui-svelte/core';
	import { use_dimensions } from '../dimensions.ts';

	// Session name at the top right, Git status at the bottom left.
	let {
		name = '',
		git,
		tinted = false,
		title = '',
		theme,
	}: {
		name?: string;
		git?: GitPart[];
		tinted?: boolean;
		title?: string;
		theme: Theme;
	} = $props();

	const dimensions = use_dimensions();

	const label = $derived.by(() => {
		if (!git) return name_label(name, title, dimensions.width);

		if (!git.length) return '';

		return new StyledText(
			git.map(({ text, tone }) => ({
				__isChunk: true,
				text,
				fg: parseColor(theme[tone]),
			})),
		);
	});
</script>

{#if label}<text
		position="absolute"
		{...git ? { bottom: -1, left: 1 } : { top: -1, right: 1 }}
		fg={tinted ? theme.background : theme.muted}
		bg={tinted ? theme.accent : undefined}
		content={label}
	></text>{/if}
