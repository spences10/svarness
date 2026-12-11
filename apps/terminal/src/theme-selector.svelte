<script lang="ts">
	import { theme_named, themes, type Theme } from '@svarness/view';
	import {
		MouseButton,
		type KeyEvent,
		type MouseEvent,
	} from 'opentui-svelte/core';
	import { untrack } from 'svelte';

	let {
		theme,
		onpick,
		onclose,
	}: {
		theme: Theme;
		// The theme to show now: each one browsed to, and on Esc the one
		// the chooser opened with.
		onpick: (theme: Theme) => void;
		onclose: () => void;
	} = $props();

	// The theme to go back to on Esc.
	const before = untrack(() => theme.name);

	const options = themes.map(({ name }) => ({
		name,
		description: '',
	}));

	let selected = $derived(
		themes.findIndex((option) => option.name === theme.name),
	);

	function click_row(event: MouseEvent) {
		if (event.button !== MouseButton.LEFT || !event.currentTarget)
			return;
		// Each native select option occupies one row, with all rows visible.
		const choice = themes[event.y - event.currentTarget.y];

		if (!choice) return;
		onpick(choice);
		onclose();
	}

	function cancel() {
		if (theme.name !== before) onpick(theme_named(before));
		onclose();
	}

	function escape(key: KeyEvent) {
		if (key.name !== 'escape') return;
		key.preventDefault();
		cancel();
	}
</script>

<box
	title="Theme"
	titleColor={theme.accent}
	border
	borderColor={theme.border}
	backgroundColor={theme.surface}
	flexDirection="column"
	paddingX={1}
	flexShrink={0}
>
	<text fg={theme.muted}
		>↑/↓ try a theme · Enter or click keeps it</text
	>
	<select
		focused
		{options}
		selectedIndex={selected}
		height={themes.length}
		flexShrink={0}
		wrapSelection
		showDescription={false}
		backgroundColor={theme.surface}
		focusedBackgroundColor={theme.surface}
		textColor={theme.text}
		focusedTextColor={theme.text}
		selectedBackgroundColor={theme.accent}
		selectedTextColor={theme.background}
		onChange={(index) => onpick(themes[index])}
		onSelect={() => onclose()}
		onMouseDown={click_row}
		onKeyDown={escape}
	></select>
	<text
		fg={theme.muted}
		onMouseDown={(event) => {
			if (event.button === MouseButton.LEFT) cancel();
		}}>[Esc Cancel]</text
	>
</box>
