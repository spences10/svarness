<script lang="ts">
	import { getRenderer, onKeyPress } from 'opentui-svelte';

	const renderer = getRenderer();

	// No app is up to ask twice: Ctrl+C quits at once.
	onKeyPress((key) => {
		if (key.ctrl && !key.shift && key.name === 'c')
			renderer.destroy();
	});
</script>

<!-- Drawn in the terminal while /reload builds the app again, so the wait is
     not a screen that looks like the app died. -->
<box flexGrow={1} paddingLeft={1} paddingTop={1}>
	<text whiteSpace="pre"
		>Building the app again in this terminal…</text
	>
</box>
