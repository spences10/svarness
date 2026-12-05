<script lang="ts">
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton, type TextareaRenderable, type ScrollBoxRenderable } from 'opentui-svelte/core';
	import type { Harness, Proposal } from '@sth/core';
	import { preview } from './preview';

	let { proposal, harness }: { proposal: Proposal; harness: Harness } = $props();
	let replacement = $derived(proposal.after);
	let editing = $state(false);
	let editor: TextareaRenderable;
	let scroll: ScrollBoxRenderable;

	function toggle_editor() {
		if (editing) replacement = editor.plainText;
		editing = !editing;
	}
	function accept() {
		void harness.approve(replacement === proposal.after ? undefined : replacement);
	}
	onKeyPress(key => {
		if (key.name === 'f2') toggle_editor();
		else if (editing && key.name === 'escape') editing = false;
		else if (!editing && key.name === 'f3') accept();
		else if (!editing && key.name === 'f4') harness.decline();
		else if (!editing && key.name === 'pageup') scroll.scrollBy(-1, 'viewport');
		else if (!editing && key.name === 'pagedown') scroll.scrollBy(1, 'viewport');
		else return;
		key.preventDefault();
	});
</script>

{#snippet action(label: string, fn: () => void)}
	<text fg="#93baff" onMouseDown={(e) => { if (e.button === MouseButton.LEFT) fn(); }}>{label}</text>
{/snippet}

<text fg="#eac179" flexShrink={0}>Review · {proposal.path}</text>
<text flexShrink={0} content={proposal.summary}></text>
{#if editing}
	<box border title="Full replacement" flexGrow={1} minHeight={1}>
		<textarea focused flexGrow={1} initialValue={replacement} keyBindings={[{ name: 'a', ctrl: true, action: 'select-all' }]} {@attach el => { editor = el.renderable; }}></textarea>
	</box>
	<box flexDirection="row" gap={2} flexShrink={0}>
		{@render action('[F2 Preview edits]', toggle_editor)}
		{@render action('[Esc Cancel edits]', () => { editing = false; })}
		<text>Ctrl+A select all</text>
	</box>
{:else}
	<scrollbox flexGrow={1} minHeight={1} flexBasis={0} {@attach el => { scroll = el.renderable; }}>
		<text content={preview(proposal.before, replacement)}></text>
	</scrollbox>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{@render action('[F2 Edit]', toggle_editor)}
		{@render action('[F3 Accept]', accept)}
		{@render action('[F4 Decline]', () => harness.decline())}
	</box>
{/if}
