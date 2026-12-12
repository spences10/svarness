<script lang="ts">
	import {
		edit_secret,
		paste_secret,
	} from '@svarness/app/secret-entry';
	import { mask } from '@svarness/model/secrets';
	import type { InputProps } from '@svarness/ui';
	import { onKeyPress, onPaste } from 'opentui-svelte';

	let {
		value,
		oninput,
		onsubmit,
		placeholder,
		max_length,
		masked,
		focused,
		fg,
		bg,
		placeholder_color,
		cursor_color,
	}: InputProps = $props();

	// A secret has no input element: its characters are taken from the keys and
	// the paste, and only dots are drawn.
	onKeyPress((key) => {
		if (!masked || !focused) return;

		if (key.name === 'return' || key.name === 'kpenter') {
			onsubmit?.();
			key.preventDefault();

			return;
		}

		const next = edit_secret(value, key);

		if (next !== undefined) {
			oninput(next);
			key.preventDefault();
		}
	});

	onPaste((event) => {
		if (!masked || !focused) return;

		oninput(paste_secret(value, event.bytes));
		event.preventDefault();
	});
</script>

{#if masked}
	<text
		fg={value ? fg : placeholder_color}
		{bg}
		content={'› ' + (value ? mask(value) : (placeholder ?? ''))}
	></text>
{:else}
	<input
		{focused}
		{value}
		{placeholder}
		maxLength={max_length}
		onInput={oninput}
		onSubmit={onsubmit ? () => onsubmit() : undefined}
		textColor={fg}
		focusedTextColor={fg}
		backgroundColor={bg}
		focusedBackgroundColor={bg}
		placeholderColor={placeholder_color}
		cursorColor={cursor_color}
	/>
{/if}
