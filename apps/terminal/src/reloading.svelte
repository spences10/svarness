<script lang="ts">
	import { getRenderer, onKeyPress } from 'opentui-svelte';
	import Box from './primitives/box.svelte';
	import Text from './primitives/text.svelte';

	const renderer = getRenderer();

	onKeyPress((key) => {
		if (key.ctrl && !key.shift && key.name === 'c')
			renderer.destroy();
	});
</script>

<Box flexGrow={1} padding={1}>
	<Text content="Building the app again in this terminal…" />
</Box>
