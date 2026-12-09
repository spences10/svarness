<script lang="ts">
	import { string_width } from '../string-width.ts';
	import type { WidgetRecord } from '@svarness/core';
	import {
		ago_short,
		clip_segments,
		widget_args_text,
		widget_tone,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import { now } from '../clock.svelte.ts';
	import { text_room, use_dimensions } from '../dimensions.ts';
	import CheckWidget from './check-widget.svelte';
	import FileWidget from './file-widget.svelte';
	import GitWidget from './git-widget.svelte';
	import UsageWidget from './usage-widget.svelte';

	let {
		widget,
		theme,
		onclose,
		onpin,
		width,
	}: {
		widget: Omit<WidgetRecord, 'live'> & { live?: boolean };
		theme: Theme;
		// Present: a × in the header stops and unpins the widget.
		onclose?: () => void;
		// Present on a live widget: a pin control in the header (Ctrl+P pins the newest).
		onpin?: () => void;
		// Columns for the widget's content; the pinned column passes its own.
		width?: number;
	} = $props();

	const dimensions = use_dimensions();

	// Room for text: terminal, app padding, scrollbar, left border and padding.
	const room = $derived(width ?? text_room(dimensions));

	const live = $derived(widget.live !== false);

	const color = $derived(
		theme[widget_tone(live, widget.value.status)],
	);

	const args = $derived(widget_args_text(widget.args));

	// Only a live widget reads the clock, so an ended one does not tick.
	const updated = $derived(
		live ? ago_short(widget.updated_at, now()) : '',
	);

	// The header stays on one line: the arguments (the file name) give way with an ellipsis.
	const tail = $derived(live ? updated : 'last value');

	const head_args = $derived.by(() => {
		if (!args) return '';
		const controls = (onpin && live ? 8 : 0) + (onclose ? 2 : 0);
		const fixed = `● ${live ? 'live' : 'ended'} · ${widget.source}  · ${tail}`;
		const space = room - controls - string_width(fixed);

		return clip_segments([{ text: args }], Math.max(3, space), (t) =>
			string_width(t),
		)
			.map((x) => x.text)
			.join('');
	});
</script>

<box
	marginTop={1}
	border={['left']}
	borderColor={color}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<box flexDirection="row" flexShrink={0}>
		<text fg={theme.muted} wrapMode="none" flexGrow={1} flexShrink={1}
			><span fg={color}>●</span>
			{live ? 'live' : 'ended'} ·
			<b fg={theme.text}>{widget.source}</b>{head_args
				? ' ' + head_args
				: ''} · {tail}</text
		>
		{#if onpin && live}
			<text
				fg={theme.accent}
				flexShrink={0}
				marginLeft={1}
				content="pin ^P"
				selectable={false}
				onMouseDown={(e) => {
					if (e.button === MouseButton.LEFT) onpin();
				}}
			></text>
		{/if}
		{#if onclose}
			<text
				fg={theme.muted}
				flexShrink={0}
				marginLeft={1}
				content="×"
				selectable={false}
				onMouseDown={(e) => {
					if (e.button === MouseButton.LEFT) onclose();
				}}
			></text>
		{/if}
	</box>
	{#if widget.value.status === 'error'}
		<text
			fg={theme.danger}
			wrapMode="word"
			content={widget.value.text}
		></text>
	{:else if widget.source === 'file'}
		<FileWidget value={widget.value} {theme} width={room} />
	{:else if widget.source === 'git_status'}
		<GitWidget value={widget.value} {theme} />
	{:else if widget.source === 'check'}
		<CheckWidget value={widget.value} {theme} />
	{:else if widget.source === 'usage'}
		<UsageWidget {widget} {live} {theme} />
	{:else}
		<text
			fg={theme.text}
			wrapMode="word"
			content={widget.value.text.split('\n').slice(0, 12).join('\n')}
		></text>
	{/if}
</box>
