<script lang="ts">
	import type { RewindAction } from '@svarness/app/commands/session-commands';
	import type { Turn } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';
	import { use_dimensions } from './dimensions.ts';

	let {
		turns,
		theme,
		onchoose,
		onclose,
	}: {
		turns: readonly Turn[];
		theme: Theme;
		onchoose: (turn_index: number, action: RewindAction) => void;
		onclose: () => void;
	} = $props();

	const dimensions = use_dimensions();

	// Newest first.
	let ordered = $derived(turns.toReversed());
	let selected = $state(0);

	let count = $derived(
		Math.max(2, Math.min(8, Math.floor(dimensions.height / 3))),
	);

	let start = $derived(Math.max(0, selected - count + 1));
	const text_width = 34;
	const files_width = 24;

	const clip = (text: string, width: number) => {
		const line = text.replace(/\s+/g, ' ').trim();

		return line.length > width
			? line.slice(0, width - 1) + '…'
			: line;
	};

	const pad = (text: string, width: number) => text.padEnd(width);

	const files_of = (turn: Turn) =>
		turn.files.length ? clip(turn.files.join(', '), files_width) : '';

	const actions: [string, string, RewindAction][] = [
		['Enter', 'Rewind conversation + files', 'files'],
		['c', 'Conversation only', 'conversation'],
		['b', 'Branch from here', 'branch'],
	];

	function choose(action: RewindAction) {
		const turn = ordered[selected];

		if (turn) onchoose(turn.index, action);
	}

	onKeyPress((key) => {
		if (key.ctrl || key.meta || key.shift) return;

		if (key.name === 'escape') onclose();
		else if (key.name === 'up' || key.name === 'down') {
			if (ordered.length)
				selected =
					(selected +
						(key.name === 'down' ? 1 : -1) +
						ordered.length) %
					ordered.length;
		} else if (key.name === 'return' || key.name === 'kpenter')
			choose('files');
		else if (key.name === 'c') choose('conversation');
		else if (key.name === 'b') choose('branch');
		else return;
		key.preventDefault();
	});
</script>

<box
	title=" Rewind "
	titleColor={theme.accent}
	border
	borderStyle="rounded"
	borderColor={theme.accent}
	backgroundColor={theme.surface}
	paddingX={2}
	paddingY={1}
	width={72}
	flexShrink={0}
>
	{#each ordered.slice(start, start + count) as turn, i (turn.index)}
		{@const active = start + i === selected}
		<text
			height={1}
			whiteSpace="pre"
			fg={active ? theme.accent : theme.text}
			onMouseDown={(e) => {
				if (e.button === MouseButton.LEFT) selected = start + i;
			}}
			>{(active ? '› ' : '  ') +
				pad(String(turn.index + 1), 3) +
				pad(clip(turn.user_text, text_width), text_width + 1)}<span
				fg={theme.muted}
				>{files_of(turn) ||
					(turn.changes_applied ? '' : 'no file changes')}</span
			></text
		>
	{:else}
		<text fg={theme.warning} content="No turns to rewind to."></text>
	{/each}
	<text
		marginTop={1}
		fg={theme.muted}
		content="Rewind to the selected turn:"
	></text>
	{#each actions as [key, label, action] (action)}
		<text
			height={1}
			whiteSpace="pre"
			fg={theme.text}
			onMouseDown={(e) => {
				if (e.button === MouseButton.LEFT) choose(action);
			}}><span fg={theme.accent}>{pad(key, 6)}</span>{label}</text
		>
	{/each}
	<text
		fg={theme.muted}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) onclose();
		}}>↑/↓ select · Esc cancel</text
	>
</box>
