<script lang="ts">
	import { createSubscriber } from 'svelte/reactivity';
	import { onKeyPress } from 'opentui-svelte';
	import type { ScrollBoxRenderable, TextareaRenderable } from 'opentui-svelte/core';
	import type { Harness } from '@sth/core';
	import Review from './Review.svelte';

	let { harness, path, mode, command }: { harness: Harness; path: string; mode: string; command?: string } = $props();
	function observe(source: Harness) {
		const track = createSubscriber(update => source.subscribe(update));
		return () => { track(); return source.getState(); };
	}
	let observe_state = $derived(observe(harness));
	let snapshot = $derived(observe_state());
	let can_start = $derived(['idle', 'checked', 'declined', 'stale', 'error'].includes(snapshot.phase));
	let input: TextareaRenderable;
	let log: ScrollBoxRenderable;
	function submit() {
		const instruction = input.plainText.trim();
		if (can_start && instruction) {
			input.clear();
			void harness.start(path, instruction);
		}
	}
	onKeyPress(key => {
		if (snapshot.phase === 'review') return;
		if (key.name === 'pageup') log.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') log.scrollBy(1, 'viewport');
		else return;
		key.preventDefault();
	});
</script>

<box height="100%" paddingX={1}>
	<text fg="#7cdcbb" flexShrink={0}>Edit harness · {mode} · {path}</text>
	{#if snapshot.phase === 'review'}
		{#if command}<text flexShrink={0} content={'Check after acceptance: ' + command}></text>{/if}
		<Review {harness} proposal={snapshot.proposal} />
	{:else}
		<scrollbox flexGrow={1} flexBasis={0} minHeight={1} {@attach el => { log = el.renderable; }}>
			{#if snapshot.phase === 'idle'}
				<text>Describe a change to the selected file.</text>
			{:else if snapshot.phase === 'planning'}
				<text>Planning a change to {snapshot.path}…</text>
			{:else if snapshot.phase === 'applying'}
				<text>Applying the approved edit…</text>
			{:else if snapshot.phase === 'checking'}
				<text>Edit applied. Running the project check…</text>
			{:else if snapshot.phase === 'checked'}
				<text fg={snapshot.result.exitCode === 0 ? '#7cdcbb' : '#ff9e98'}>Applied · {snapshot.result.exitCode === 0 ? 'Check passed' : 'Check failed'}</text>
				<text content={'Command: ' + snapshot.result.command}></text>
				<text>Exit code: {snapshot.result.exitCode ?? 'none'}</text>
				<text content={snapshot.result.output || '(no output)'}></text>
			{:else if snapshot.phase === 'declined'}
				<text>Declined. No change applied.</text>
			{:else if snapshot.phase === 'stale'}
				<text fg="#eac179">Stale proposal: the file changed. Nothing applied. Request a new proposal.</text>
			{:else if snapshot.phase === 'error'}
				<text fg="#ff9e98" content={'Error: ' + snapshot.message}></text>
				<text>{snapshot.applied ? 'The edit was applied.' : 'No change applied.'}</text>
			{/if}
		</scrollbox>
		{#if can_start}
			<box border title="Instruction" height={4} flexShrink={0}>
				<textarea focused flexGrow={1} placeholder="Describe the edit…"
					keyBindings={[
						{ name: 'return', action: 'submit' }, { name: 'return', shift: true, action: 'newline' },
						{ name: 'kpenter', action: 'submit' }, { name: 'kpenter', shift: true, action: 'newline' }
					]}
					onSubmit={submit} {@attach el => { input = el.renderable; }}
				></textarea>
			</box>
			<text flexShrink={0}>Enter submit · Shift+Enter newline</text>
		{/if}
	{/if}
	<text fg="#a6b4c8" flexShrink={0}>PgUp/PgDn scroll · Ctrl+C quit</text>
</box>
