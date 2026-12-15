<script lang="ts">
	import {
		server_value,
		type McpServerRow,
	} from '@svarness/app/settings/mcp-fields';
	import type { SettingsRow } from '@svarness/app/settings/rows';
	import type {
		Field,
		Settings,
	} from '@svarness/app/settings/settings.svelte';
	import { clip_label } from '@svarness/app/status';
	import { status_badge, type Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';

	const { Text } = get_primitives();

	// One row of the settings panel: its label and its value.
	let {
		f,
		active,
		editing,
		settings,
		theme,
		label_width,
		onsave,
	}: {
		f: SettingsRow;
		active: boolean;
		editing: boolean;
		settings: Settings;
		theme: Theme;
		label_width: number;
		onsave: (key: Field['key'], value: string) => void;
	} = $props();

	function server_color(f: McpServerRow) {
		const state = f.status.state;

		if (state === 'disabled') return theme.muted;

		if (state === 'connected') return theme.success;

		return state === 'failed' ? theme.danger : theme.warning;
	}

	const arrows = $derived(
		active &&
			(f.kind === 'choice' ||
				f.kind === 'server' ||
				f.kind === 'extension'),
	);

	const editor = $derived(
		active && editing && f.kind === 'text' ? f : undefined,
	);

	function label_color() {
		if (active) return theme.accent;

		return f.kind === 'heading' ? theme.text : theme.muted;
	}
</script>

<box width={label_width + 2} flexShrink={0}>
	<text
		fg={label_color()}
		content={(active ? '› ' : '  ') +
			clip_label(f.label, label_width)}
	></text>
</box>
<box width={2} flexShrink={0}>
	{#if editor || arrows}
		<text fg={theme.accent} content={editor ? '›' : '‹'}></text>
	{/if}
</box>
{#if editor}
	{@const field = editor}
	<input
		flexGrow={1}
		value={settings.get(field.key)}
		{@attach (el) => {
			el.renderable.focus();
		}}
		placeholder={field.placeholder}
		textColor={theme.text}
		focusedTextColor={theme.text}
		backgroundColor={theme.background}
		focusedBackgroundColor={theme.background}
		placeholderColor={theme.muted}
		cursorColor={theme.accent}
		onSubmit={(value) => {
			onsave(field.key, value.trim());
		}}
	/>
{:else if f.kind === 'heading'}
	<text fg={theme.muted} content={`${f.count}`}></text>
{:else if f.kind === 'server'}
	<text fg={server_color(f)} content={server_value(f.status)}></text>
{:else if f.kind === 'extension'}
	<Text fg={active ? theme.text : theme.muted} content={f.value} />
{:else if f.kind === 'group' || f.kind === 'file' || f.kind === 'action'}
	<text
		fg={active ? theme.text : theme.muted}
		content={f.kind === 'action' ? 'Enter' : '›'}
	></text>
{:else if active && f.key === 'badge_style'}
	{@const preview = status_badge(
		settings.shown(f),
		'info',
		theme,
		settings.badge_style,
	)}
	<Text pre {...preview.style} content={preview.text} />
{:else}
	{@const bright = f.kind === 'choice' ? active : settings.get(f.key)}
	<text
		fg={bright ? theme.text : theme.muted}
		content={settings.shown(f)}
	></text>
{/if}
{#if arrows}<text fg={theme.accent} content=" ›"></text>{/if}
