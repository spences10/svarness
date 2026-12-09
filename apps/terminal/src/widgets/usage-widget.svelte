<script lang="ts">
	import type { WidgetRecord } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import Usage from '@svarness/ui/usage.svelte';
	import type { Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';

	let {
		widget,
		live,
		theme,
	}: {
		widget: Omit<WidgetRecord, 'live'>;
		live: boolean;
		theme: Theme;
	} = $props();

	set_primitives(terminal_primitives());
</script>

<!-- Live: the usage directive re-reads when a turn ends. Ended: the last value. -->
{#if live}
	<Usage
		args={{
			scope:
				widget.args.scope === 'workspace' ? 'workspace' : 'session',
		}}
		{theme}
	/>
{:else}
	<text fg={theme.text} wrapMode="word" content={widget.value.text}
	></text>
{/if}
