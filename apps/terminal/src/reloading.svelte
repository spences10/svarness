<script lang="ts">
	import { getRenderer, onKeyPress } from 'opentui-svelte';

	const renderer = getRenderer();

	onKeyPress((key) => {
		if (key.ctrl && !key.shift && key.name === 'c')
			renderer.destroy();
	});
</script>

<box flexGrow={1} paddingLeft={1} paddingTop={1}>
	<text whiteSpace="pre">
		Building the app again in this terminal…
	</text>
</box>
