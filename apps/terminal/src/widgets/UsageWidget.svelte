<script lang="ts">
	import type { WidgetRecord } from '@sth/core';
	import { set_primitives } from '@sth/ui';
	import Usage from '@sth/ui/Usage.svelte';
	import type { Theme } from '@sth/view';
	import { terminal_primitives } from '../primitives';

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
