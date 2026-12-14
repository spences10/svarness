<script lang="ts">
	import type { Turn } from '@svarness/domain';
	import { set_primitives } from '@svarness/ui';
	import RewindPanel from '@svarness/ui/rewind-panel.svelte';
	import type { RewindChoice, Theme } from '@svarness/presentation';
	import { use_dimensions } from './dimensions.ts';
	import { terminal_primitives } from './primitives/index.ts';

	let {
		turns,
		theme,
		onchoose,
		onclose,
	}: {
		turns: readonly Turn[];
		theme: Theme;
		onchoose: (turn_index: number, action: RewindChoice) => void;
		onclose: () => void;
	} = $props();

	set_primitives(terminal_primitives());

	const dimensions = use_dimensions();

	const rows = $derived(
		Math.max(2, Math.min(8, Math.floor(dimensions.height / 3))),
	);
</script>

<RewindPanel {turns} {theme} {rows} {onchoose} {onclose} />
