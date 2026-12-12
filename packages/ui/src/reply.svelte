<script lang="ts" generics="Change extends ActivityChange, View">
	import type {
		CheckResult,
		CommandRun,
		WidgetRecord,
	} from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		flip,
		reply_activity,
		type ActivityChange,
		type CodeColors,
	} from '@svarness/view';
	import { untrack } from 'svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import { set_reply_parts } from './reply-parts.ts';

	let {
		message,
		streaming,
		theme,
		compact = false,
		open = false,
		max_lines = Infinity,
		onpin = () => {},
	}: {
		message: {
			role?: 'user' | 'assistant';
			text: string;
			changes?: readonly Change[];
			commands?: readonly CommandRun[];
			check?: CheckResult;
			widgets?: readonly WidgetRecord[];
			views?: readonly View[];
		};
		streaming: boolean;
		theme: CodeColors;
		compact?: boolean;
		open?: boolean;
		max_lines?: number;
		onpin?: (id: number) => void;
	} = $props();

	const { Box, Text, text_room } = get_primitives();
	const room = text_room();

	// One document per reply: it takes only the new suffix while the text grows.
	const doc = new MarkdownDocument();

	// Effects do not run when the page renders to a string.
	untrack(() => doc.sync(message.text, !streaming));

	$effect.pre(() => {
		const current = message.text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

	let expanded = $derived(open || !compact);

	const activity = $derived(
		reply_activity(doc.blocks, message, {
			compact,
			expanded,
			room: room() ?? 100,
		}),
	);

	set_reply_parts({
		changes: () => message.changes,
		command: (index) => message.commands?.[index],
		check: () => message.check,
		widget: (id) => message.widgets?.find((w) => w.id === id),
		view: (index) => message.views?.[index],
		diff_lines: () => max_lines,
		pin: (id) => onpin(id),
		owns: (id) => activity.owners.has(id),
	});

	function toggle() {
		// Close outputs opened inside the group, never a failed command.
		if (expanded) activity.opened.forEach(flip);

		expanded = !expanded;
	}
</script>

<Box marginTop={1} flexShrink={0}>
	{#if activity.summary}
		<Text
			fg={theme.accent}
			content={`${expanded ? '▾' : '▸'} ${activity.summary}`}
			onclick={toggle}
			{expanded}
		/>
		{#if !expanded && activity.paths}
			<Text fg={theme.success} content={activity.paths} wrap />
		{/if}
	{/if}
	<Markdown
		node={doc.root}
		{theme}
		{streaming}
		display={activity.display}
		{open}
	/>
</Box>
