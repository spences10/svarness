<script lang="ts">
	import type { WidgetRecord } from '@sth/core';
	import Usage from '../directives/Usage.svelte';
	import type { Theme } from '@sth/view';

	let {
		widget,
		live,
		theme,
	}: {
		widget: Omit<WidgetRecord, 'live'>;
		live: boolean;
		theme: Theme;
	} = $props();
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
