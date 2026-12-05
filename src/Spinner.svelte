<script lang="ts">
	import { onMount } from 'svelte';

	const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
	let index = $state(0);
	onMount(() => {
		const timer = setInterval(() => { index = (index + 1) % frames.length; }, 100);
		return () => clearInterval(timer);
	});
</script>

<text fg="#a6b4c8">{frames[index]} Working…</text>
