<script lang="ts">
	import type { InputProps } from '@svarness/ui';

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

	const style = $derived(
		[
			'display:block',
			'width:100%',
			'box-sizing:border-box',
			'min-width:0',
			'padding:0',
			'border:0',
			'outline:0',
			'font:inherit',
			'color:' + (fg ?? 'inherit'),
			'background:' + (bg ?? 'transparent'),
			cursor_color ? `caret-color:${cursor_color}` : '',
			placeholder_color ? `--placeholder:${placeholder_color}` : '',
		]
			.filter(Boolean)
			.join(';'),
	);
</script>

<!-- data-input: on_key hears keys typed here (keys.ts). -->
<input
	data-input
	type={masked ? 'password' : 'text'}
	autocomplete={masked ? 'new-password' : 'off'}
	spellcheck="false"
	{value}
	{placeholder}
	maxlength={masked ? undefined : max_length}
	{style}
	oninput={(event) => oninput(event.currentTarget.value)}
	onkeydown={(event) => {
		if (event.key === 'Enter' && !event.isComposing) onsubmit?.();
	}}
	{@attach (element) => {
		if (focused) element.focus();
	}}
/>

<style>
	input::placeholder {
		color: var(--placeholder, inherit);
		opacity: 0.7;
	}
</style>
