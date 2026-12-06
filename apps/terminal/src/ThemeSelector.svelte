<script lang="ts">
	import {
		MouseButton,
		type KeyEvent,
		type MouseEvent,
	} from 'opentui-svelte/core';
	import { themes, type Theme } from '@svarness/view';

	let {
		theme,
		onchoose,
		onclose,
	}: {
		theme: Theme;
		onchoose: (theme: Theme) => void;
		onclose: () => void;
	} = $props();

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

		if (choice) onchoose(choice);
	}

	function cancel(key: KeyEvent) {
		if (key.name === 'escape') {
			key.preventDefault();
			onclose();
		}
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
	<text fg={theme.muted}>↑/↓ browse · Enter or click to apply</text>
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
		onSelect={(index) => onchoose(themes[index])}
		onMouseDown={click_row}
		onKeyDown={cancel}
	></select>
	<text
		fg={theme.muted}
		onMouseDown={(event) => {
			if (event.button === MouseButton.LEFT) onclose();
		}}>[Esc Cancel]</text
	>
</box>
