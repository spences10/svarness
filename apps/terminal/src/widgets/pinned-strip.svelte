<script lang="ts">
	import {
		first_line,
		pin_strip_rows,
	} from '@svarness/app/widgets/pins';
	import type { Widget } from '@svarness/core';
	import {
		check_heading,
		check_widget_data,
		widget_args_text,
		widget_tone,
		type Theme,
	} from '@svarness/view';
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
		{@const check = check_widget_data(widget)}
		{@const tone = widget_tone(
			widget.live,
			widget.value.status,
			check?.exit_code,
		)}
		<box flexDirection="row" height={1} flexShrink={0}>
			<text
				fg={theme.muted}
				flexGrow={1}
				flexShrink={1}
				wrapMode="none"
				><span fg={theme[tone]}>●</span>
				{widget.live ? 'live' : 'ended'} ·
				<b fg={theme.text}
					>{check ? check_heading(check.exit_code) : widget.source}</b
				>
				{widget_args_text(widget.args)} ·
				{check?.command ?? first_line(widget.value.text)}</text
			>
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
