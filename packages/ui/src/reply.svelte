<script lang="ts">
	import type { ChatMessage } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		reply_activity,
		type CodeColors,
	} from '@svarness/presentation';
	import { untrack } from 'svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import { display_reply, set_reply_parts } from './reply-parts.ts';

	let {
		message,
		streaming,
		theme,
		compact = false,
		open = false,
		max_lines = Infinity,
		onpin = () => {},
	}: {
		message: ChatMessage;
		streaming: boolean;
		theme: CodeColors;
		compact?: boolean;
		open?: boolean;
		max_lines?: number;
		onpin?: (id: number) => void;
	} = $props();

	const { Box } = get_primitives();

	// One document per reply: it takes only the new suffix while the text grows.
	const doc = new MarkdownDocument();

	const text = $derived(display_reply(message));

	$effect.pre(() => {
		const current = text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

	const widget = (id: number) =>
		message.widgets?.find((w) => w.id === id && !w.pinned);

	const activity = $derived(
		reply_activity(doc.blocks, compact, widget),
	);

	set_reply_parts({
		changes: () => message.changes,
		read: (index) => message.reads?.[index],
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
		{open}
	/>
</Box>
