<script lang="ts">
	// The list a command opened, drawn by the shared picker above the
	// composer. What is typed in the draft filters it.
	import CommandPicker from '@svarness/ui/command-picker.svelte';
	import { css_theme, picker_footer } from '@svarness/view';
	import type { WirePick } from '../wire/index.ts';
	import { ChosenList } from './chosen-list.svelte.ts';

	let {
		pick,
		text = $bindable(''),
		apply,
		close,
		focus,
	}: {
		pick: WirePick | null;
		text: string;
		// Applies a row; true when it was accepted.
		apply: (id: string) => Promise<boolean>;
		close: () => void;
		focus: () => void;
	} = $props();

	const list = new ChosenList({
		draft: () => text,
		pick: () => pick,
		apply: (id) => apply(id),
		close: () => close(),
		finish() {
			text = '';
			focus();
		},
	});

	// A key of the draft while a list is open; true when it was used.
	export const key = (event: KeyboardEvent) => list.key(event);
</script>

{#if pick}
	<CommandPicker
		title={pick.title}
		options={list.choosing.rows}
		selected={list.choosing.visible_index}
		theme={css_theme}
		grouped={list.choosing.grouped}
		footer={picker_footer({ legend: list.choosing.legend })}
		onchoose={(option) => void list.choose(option.id)}
		onclose={() => list.close()}
	/>
{/if}
