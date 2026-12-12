<script lang="ts">
	import { MarkdownDocument } from '@svarness/markdown';
	import { reply_activity, type CodeColors } from '@svarness/view';
	import { untrack } from 'svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import {
		display_reply,
		set_reply_parts,
		type TranscriptMessage,
	} from './reply-parts.ts';

	let {
		message,
		streaming,
		theme,
		compact = false,
		open = false,
		max_lines = Infinity,
		onpin = () => {},
	}: {
		message: TranscriptMessage;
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

	// Effects do not run when the page renders to a string.
	untrack(() => doc.sync(text, !streaming));

	$effect.pre(() => {
		const current = text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

	const activity = $derived(
		reply_activity(doc.blocks, message, compact),
	);

	set_reply_parts({
		changes: () => message.changes,
		read: (index) => message.reads?.[index],
		command: (index) => message.commands?.[index],
		check: () => message.check,
		compact: () => compact,
		open: () => open,
		widget: (id) => message.widgets?.find((w) => w.id === id),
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
