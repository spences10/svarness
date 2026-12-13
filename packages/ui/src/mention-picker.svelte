<script lang="ts">
	import {
		clip_line,
		type CodeColors,
		type Keystroke,
		type Mention,
		type MentionMessage,
		type MentionSource,
	} from '@svarness/view';
	import { getAbortSignal } from 'svelte';
	import MentionResults from './mention-results.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		mention,
		messages,
		source,
		dimensions,
		theme,
		onchoose,
		onclose,
	}: {
		mention: Mention;
		messages: readonly MentionMessage[];
		source: MentionSource;
		dimensions: { width: number; height: number };
		theme: CodeColors;
		onchoose: (path: string, browse: boolean) => void;
		onclose: () => void;
	} = $props();

	const { Box, Text, on_key } = get_primitives();

	// Only crossing a directory boundary starts another walk. Filtering the
	// current list is local, including on the browser twin.
	const directory = $derived(mention.directory);

	const listing = $derived(
		source.list_files(directory || '.', getAbortSignal()),
	);

	let results = $state<MentionResults>();

	// The browser's textarea forwards its own keys; OpenTUI uses on_key.
	export function key(press: Keystroke) {
		if (press.shift || press.alt) return false;

		if (press.ctrl) {
			if (press.name !== 'g') return false;
			results?.preview();
		} else if (press.name === 'escape') onclose();
		else if (press.name === 'up' || press.name === 'down')
			results?.move(press.name === 'up' ? -1 : 1);
		else if (press.name === 'return' || press.name === 'tab')
			results?.choose(press.name === 'tab');
		else return false;

		// Enter never submits the draft while loading or on an empty result.
		return true;
	}

	on_key(key);
</script>

<Box
	border
	rounded
	title={' ' +
		clip_line(
			'Workspace files' + (directory ? ' · ' + directory : ''),
			Math.max(10, dimensions.width - 12),
		) +
		' '}
	titleColor={theme.accent}
	borderColor={theme.border}
	backgroundColor={theme.surface}
	paddingX={1}
	flexShrink={0}
>
	{#await listing}
		<Text fg={theme.muted} content="Loading…" />
	{:then files}
		<MentionResults
			bind:this={results}
			{files}
			{mention}
			{messages}
			{source}
			{dimensions}
			{theme}
			{onchoose}
		/>
	{:catch}
		<Text
			fg={theme.warning}
			content="Cannot list this directory · Esc close"
		/>
	{/await}
</Box>
