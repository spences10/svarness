<script lang="ts">
	import {
		first_line,
		pin_strip_rows,
	} from '@svarness/app/widgets/pins';
	import { widget_args_text, type Widget } from '@svarness/core';
	import {
		widget_status_prefix,
		widget_tone,
		type Theme,
	} from '@svarness/presentation';
	import { MouseButton } from 'opentui-svelte/core';

	let {
		widgets,
		theme,
		onclose,
	}: {
		widgets: readonly Widget[];
		theme: Theme;
		onclose: (id: number) => void;
	} = $props();

	const shown = $derived(widgets.slice(-pin_strip_rows));
	const hidden = $derived(widgets.length - shown.length);
</script>

<box flexShrink={0}>
	{#if hidden > 0}
		<text fg={theme.muted} content={`+${hidden} more pinned`}></text>
	{/if}
	{#each shown as widget (widget.id)}
		{const args = $derived(widget_args_text(widget.args, true))}
		{const value = $derived(first_line(widget.value.text))}
		{const tone = $derived(
			widget_tone(widget.live, widget.value.status),
		)}
		<box flexDirection="row" height={1} flexShrink={0}>
			<text
				fg={theme.muted}
				flexGrow={1}
				flexShrink={1}
				whiteSpace="pre"
				wrapMode="none"
			>
				<span fg={theme[tone]}>●</span>
				{widget_status_prefix(widget.live)}<b fg={theme.text}>
					{widget.source}
				</b>{args ? ' ' + args : ''}{value ? ': ' + value : ''}
			</text>
			<text
				fg={theme.muted}
				flexShrink={0}
				marginLeft={1}
				content="×"
				selectable={false}
				onMouseDown={(e) => {
					if (e.button === MouseButton.LEFT) onclose(widget.id);
				}}
			></text>
		</box>
	{/each}
</box>
