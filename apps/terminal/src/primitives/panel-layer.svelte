<script lang="ts">
	import { getRenderer } from 'opentui-svelte';
	import {
		KeyEvent,
		MouseButton,
		type MouseEvent,
		type Renderable,
	} from 'opentui-svelte/core';
	import type { Snippet } from 'svelte';

	let {
		children,
		onclosed,
	}: { children: Snippet; onclosed?: () => void } = $props();

	const renderer = getRenderer();

	function outside(this: Renderable, event: MouseEvent) {
		if (event.target !== this || event.button !== MouseButton.LEFT)
			return;

		renderer.keyInput.emit(
			'keypress',
			new KeyEvent({
				name: 'escape',
				ctrl: false,
				meta: false,
				shift: false,
				option: false,
				sequence: '\x1b',
				number: false,
				raw: '\x1b',
				eventType: 'press',
				source: 'raw',
			}),
		);
	}
</script>

<box
	{@attach () => onclosed}
	position="absolute"
	top={0}
	left={0}
	width="100%"
	height="100%"
	alignItems="center"
	justifyContent="center"
	onMouseDown={outside}
>
	{@render children()}
</box>
