<script lang="ts">
	import { onDestroy } from 'svelte';
	import { getRenderer, onKeyPress } from 'opentui-svelte';
	import { SyntaxStyle, type ScrollBoxRenderable, type TextareaRenderable } from 'opentui-svelte/core';
	import { replay, type Edit, type ReplayEvent } from './replay';
	import Counter from './Counter.svelte';
	import Spinner from './Spinner.svelte';
	import EditResult from './EditResult.svelte';

	import type { LiveAgent } from './pi';

	type ReadCall = { id: string; path: string; status: 'Reading' | 'Read' | 'Read failed' };
	type Turn = { id: number; prompt: string; answer: string; reads: ReadCall[]; error?: string };
	let { live, stream = replay }: { live?: LiveAgent; stream?: () => AsyncIterable<ReplayEvent> } = $props();
	let turns = $state<Turn[]>([]);
	let edit = $state<Edit>();
	let expanded = $state(false);
	let busy = $state(false);
	let input: TextareaRenderable;
	let counter: ReturnType<typeof Counter>;
	let log: ScrollBoxRenderable;
	const renderer = getRenderer();
	const markdown_style = SyntaxStyle.fromStyles({
		'markup.heading.1': { bold: true, underline: true, fg: '#93baff' },
		'markup.heading.2': { bold: true, fg: '#7cdcbb' },
		'markup.heading.3': { bold: true, fg: '#eac179' },
		'markup.heading.4': { bold: true, fg: '#c4afff' },
		'markup.heading.5': { italic: true, fg: '#c4afff' },
		'markup.heading.6': { italic: true, fg: '#a6b4c8' },
		'markup.strong': { bold: true },
		'markup.italic': { italic: true },
		'markup.raw': { fg: '#eac179' },
		'markup.link': { underline: true, fg: '#93baff' },
		keyword: { fg: '#c4afff' },
		string: { fg: '#7cdcbb' },
		type: { fg: '#93baff' },
		number: { fg: '#eac179' },
		comment: { italic: true, fg: '#a6b4c8' },
	}, renderer.nativeScene);
	let closed = false;
	onDestroy(() => { closed = true; live?.dispose(); markdown_style.destroy(); });

	async function submit() {
		const prompt = input.plainText.trim();
		if (!prompt || busy) return;
		input.clear();
		turns.push({ id: turns.length + 1, prompt, answer: '', reads: [] });
		const turn = turns[turns.length - 1];
		edit = undefined;
		expanded = false;
		busy = true;
		try {
			if (live) {
				await live.prompt(prompt, event => {
					if (closed) return;
					if ('text' in event) turn.answer += event.text;
					else if ('read' in event) turn.reads.push({ ...event.read, status: 'Reading' });
					else {
						const call = turn.reads.find(item => item.id === event.finished.id);
						if (call) call.status = event.finished.failed ? 'Read failed' : 'Read';
					}
				});
			} else {
				for await (const event of stream()) {
					if (closed) break;
					if ('text' in event) turn.answer += event.text;
					else edit = event.edit;
				}
			}
		} catch (error) {
			if (!closed) turn.error = error instanceof Error ? error.message : String(error);
		} finally {
			busy = false;
		}
	}

	onKeyPress((key) => {
		if (key.name === 'tab') {
			if (input.focused) counter.focus();
			else input.focus();
		}
		else if (key.name === 'f2' && edit) expanded = !expanded;
		else if (key.name === 'pageup') log.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') log.scrollBy(1, 'viewport');
		else return;
		key.preventDefault();
	});
</script>

<box height="100%" paddingX={1}>
	<text flexShrink={0} fg="#7cdcbb">Svelte terminal harness · {live ? live.label + (busy ? ' · working' : '') : busy ? 'streaming replay' : 'local replay'}</text>
	<Counter bind:this={counter} />
	<scrollbox flexGrow={1} flexBasis={0} minHeight={1} stickyScroll stickyStart="bottom" {@attach (el) => { log = el.renderable; }}>
		{#each turns as turn (turn.id)}
			<box backgroundColor="#241b42" paddingX={1} marginY={1} flexShrink={0}>
				<text content={turn.prompt}></text>
			</box>
			{#each turn.reads as call (call.id)}
				<text fg="#eac179" content={call.status + ': ' + call.path}></text>
			{/each}
			{#if turn.answer.trimStart()}
				<markdown syntaxStyle={markdown_style} streaming={busy && turn.id === turns.length} content={turn.answer}></markdown>
			{:else if busy && turn.id === turns.length}
				<Spinner />
			{/if}
			{#if turn.error}
				<text fg="#ff9e98" content={'Error: ' + turn.error}></text>
			{/if}
		{:else}
			<text>{live ? 'Try: Read src/Counter.svelte and explain how the button works.' : 'Type a prompt and press Enter to replay a sample edit.'}</text>
		{/each}
	</scrollbox>
	{#if edit}
		<EditResult {edit} {expanded} />
	{/if}
	<box border borderColor="#527996" title="Prompt" height={5} flexShrink={0}>
		<textarea
			focused flexGrow={1} placeholder="Type here…"
			keyBindings={[
				{ name: 'return', action: 'submit' },
				{ name: 'return', shift: true, action: 'newline' },
				{ name: 'kpenter', action: 'submit' },
				{ name: 'kpenter', shift: true, action: 'newline' },
			]}
			onSubmit={submit}
			{@attach (el) => { input = el.renderable; }}
		></textarea>
	</box>
	<text flexShrink={0} fg="#a6b4c8">Enter send · Shift+Enter newline · PgUp/Dn scroll · Ctrl+C quit</text>
</box>
