<script lang="ts">
	import { MouseButton, type BoxRenderable } from 'opentui-svelte/core';

	let count = $state(0);
	let focused = $state(false);
	let button: BoxRenderable;

	export function focus() {
		button.focus();
	}
</script>

<box flexDirection="row" gap={1} height={1} flexShrink={0}>
	<box
		focusable
		backgroundColor={focused ? '#426e4a' : '#254261'}
		{@attach (el) => { button = el.renderable; }}
		onfocused={() => { focused = true; }}
		onblurred={() => { focused = false; }}
		onMouseDown={(event) => { if (event.button === MouseButton.LEFT) count++; }}
		onKeyDown={(key) => {
			if (key.name === 'space' || key.name === 'return') {
				count++;
				key.preventDefault();
			}
		}}
	>
		<text fg="#ffffff">[ +1 ]</text>
	</box>
	<text>Count: {count}</text>
</box>
