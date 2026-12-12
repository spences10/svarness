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
	import type { Theme } from '@svarness/view';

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
{#if active && editing && f.kind === 'text'}
	<box width={2} flexShrink={0}
		><text fg={theme.accent} content="›"></text></box
	>
	<input
		flexGrow={1}
		value={settings.get(f.key)}
		{@attach (el) => {
			el.renderable.focus();
		}}
		placeholder={f.placeholder}
		textColor={theme.text}
		focusedTextColor={theme.text}
		backgroundColor={theme.background}
		focusedBackgroundColor={theme.background}
		placeholderColor={theme.muted}
		cursorColor={theme.accent}
		onSubmit={(value) => {
			onsave(f.key, value.trim());
		}}
	/>
{:else if f.kind === 'heading'}
	<box width={2} flexShrink={0}></box>
	<text fg={theme.muted} content={`${f.count}`}></text>
{:else if f.kind === 'server'}
	<box width={2} flexShrink={0}
		><text fg={theme.accent} content={active ? '‹' : ''}></text></box
	>
	<text fg={server_color(f)} content={server_value(f.status)}></text>
	{#if active}<text fg={theme.accent} content=" ›"></text>{/if}
{:else if f.kind === 'group' || f.kind === 'file'}
	<box width={2} flexShrink={0}></box>
	<text fg={active ? theme.text : theme.muted} content="›"></text>
{:else if f.kind === 'choice'}
	<box width={2} flexShrink={0}
		><text fg={theme.accent} content={active ? '‹' : ''}></text></box
	>
	<text
		fg={active ? theme.text : theme.muted}
		content={settings.shown(f)}
	></text>
	{#if active}<text fg={theme.accent} content=" ›"></text>{/if}
{:else}
	<box width={2} flexShrink={0}></box>
	<text
		fg={settings.get(f.key) ? theme.text : theme.muted}
		content={settings.shown(f)}
	></text>
{/if}
