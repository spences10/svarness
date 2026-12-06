<script lang="ts">
	import type { Widget } from '@svarness/core';
	import {
		widget_args_text,
		widget_tone,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import { first_line, PIN_STRIP_ROWS } from './pins';

	let {
		widgets,
		theme,
		onclose,
	}: {
		widgets: readonly Widget[];
		theme: Theme;
		onclose: (id: number) => void;
	} = $props();

	const shown = $derived(widgets.slice(-PIN_STRIP_ROWS));
	const hidden = $derived(widgets.length - shown.length);
</script>

<box flexShrink={0}>
	{#if hidden > 0}
		<text fg={theme.muted} content={`+${hidden} more pinned`}></text>
	{/if}
	{#each shown as widget (widget.id)}
		<box flexDirection="row" height={1} flexShrink={0}>
			<text
				fg={theme.muted}
				flexGrow={1}
				flexShrink={1}
				wrapMode="none"
				><span
					fg={theme[widget_tone(widget.live, widget.value.status)]}
					>●</span
				>
				{widget.live ? 'live' : 'ended'} ·
				<b fg={theme.text}>{widget.source}</b>
				{widget_args_text(widget.args)} ·
				{first_line(widget.value.text)}</text
			>
			<text
				fg={theme.muted}
				flexShrink={0}
				marginLeft={1}
				content="×"
				onMouseDown={(e) => {
					if (e.button === MouseButton.LEFT) onclose(widget.id);
				}}
			></text>
		</box>
	{/each}
</box>
