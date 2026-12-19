<script lang="ts">
	import type { Turn } from '@svarness/domain';
	import {
		picker_rows,
		type RewindChoice,
		type Theme,
	} from '@svarness/presentation';
	import { set_primitives } from '@svarness/ui';
	import RewindPanel from '@svarness/ui/rewind-panel.svelte';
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

	const rows = $derived(picker_rows(dimensions.height));
</script>

<RewindPanel {turns} {theme} {rows} {onchoose} {onclose} />
