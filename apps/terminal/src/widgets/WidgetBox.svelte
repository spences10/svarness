<script lang="ts">
	import type { WidgetRecord } from '@sth/core';
	import { ago, now } from '../clock.svelte';
	import type { Theme } from '../theme';
	import CheckWidget from './CheckWidget.svelte';
	import FileWidget from './FileWidget.svelte';
	import GitWidget from './GitWidget.svelte';
	import UsageWidget from './UsageWidget.svelte';

	let {
		widget,
		theme,
	}: {
		widget: Omit<WidgetRecord, 'live'> & { live?: boolean };
		theme: Theme;
	} = $props();

	const live = $derived(widget.live !== false);
	const color = $derived(
		!live
			? theme.muted
			: widget.value.status === 'ok'
				? theme.success
				: widget.value.status === 'running'
					? theme.warning
					: theme.danger,
	);
	const args = $derived(
		Object.entries(widget.args)
			.map(([key, value]) =>
				/^[\w./:@-]+$/.test(value) && key === 'path'
					? value
					: /^[\w./:@-]+$/.test(value)
						? `${key}=${value}`
						: `${key}=${JSON.stringify(value)}`,
			)
			.join(' '),
	);
	// Only a live widget reads the clock, so an ended one does not tick.
	const updated = $derived(live ? ago(widget.updated_at, now()) : '');
</script>

<box
	marginTop={1}
	border={['left']}
	borderColor={color}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<text fg={theme.muted} wrapMode="word"
		><span fg={color}>●</span>
		{live ? 'live' : 'ended'} ·
		<b fg={theme.text}>{widget.source}</b>{args ? ' ' + args : ''} ·
		{live ? 'updated ' + updated : 'last value'}</text
	>
	{#if widget.value.status === 'error'}
		<text
			fg={theme.danger}
			wrapMode="word"
			content={widget.value.text}
		></text>
	{:else if widget.source === 'file'}
		<FileWidget value={widget.value} {theme} />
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
