<script lang="ts">
	import {
		display_reply,
		read_activity,
		thinking_block,
	} from '@svarness/core';
	import type { ChatMessage, CommandRun } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		reply_activity,
		type CodeColors,
	} from '@svarness/presentation';
	import { untrack } from 'svelte';
	import Markdown from '../markdown.svelte';
	import { get_primitives } from '../primitives.ts';
	import { set_reply_parts } from './parts.ts';

	let {
		message,
		latest,
		streaming,
		theme,
		compact = false,
		open = false,
		max_lines = Infinity,
		onpin = () => {},
	}: {
		message: ChatMessage;
		latest?: CommandRun;
		streaming: boolean;
		theme: CodeColors;
		compact?: boolean;
		open?: boolean;
		max_lines?: number;
		onpin?: (id: number) => void;
	} = $props();

	const { Box } = get_primitives();

	const doc = new MarkdownDocument();

	const text = $derived(display_reply(message));

	$effect.pre(() => {
		const current = text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

	const widget = (id: number) =>
		message.widgets?.find((w) => w.id === id && !w.pinned);

	const show_thinking = (index: number) =>
		open &&
		(!streaming ||
			message.thinking?.blocks?.[index]?.ms !== undefined);

	const activity = $derived(
		reply_activity(doc.blocks, widget, show_thinking),
	);

	set_reply_parts({
		changes: () => message.changes,
		read: (index) => read_activity(message, index),
		thinking: (index) => thinking_block(message, index),
		latest: () => latest,
		command: (index) => message.commands?.[index],
		check: () => message.check,
		compact: () => compact,
		open: () => open,
		widget,
		view: (index) => message.views?.[index],
		diff_lines: () => max_lines,
		pin: (id) => onpin(id),
		owns: (id) => activity.owners.has(id),
	});
</script>

<Box marginTop={1} flexShrink={0}>
	<Markdown
		node={doc.root}
		{theme}
		{streaming}
		display={activity.display}
	/>
</Box>
