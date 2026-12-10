<script lang="ts" generics="Change, View">
	import type {
		CheckResult,
		CommandRun,
		WidgetRecord,
	} from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import type { CodeColors } from '@svarness/view';
	import { untrack } from 'svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import { set_reply_parts } from './reply-parts.ts';

	let {
		message,
		streaming,
		theme,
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
		max_lines?: number;
		onpin?: (id: number) => void;
	} = $props();

	const { Box } = get_primitives();

	// One document per reply: it takes only the new suffix while the text grows.
	const doc = new MarkdownDocument();

	// Effects do not run when the page renders to a string.
	untrack(() => doc.sync(message.text, !streaming));

	$effect.pre(() => {
		const current = message.text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

	// The marker a leaf directive claims, if it is one that counts.
	const owner_key = (
		name: unknown,
		args: { index?: string; id?: string } | undefined,
	) => {
		const indexed = ['change', 'view', 'command'];

		if (indexed.includes(String(name)) && args?.index !== undefined)
			return String(name) + Number(args.index);

		if (name === 'check') return 'check';

		if (name === 'widget' && args?.id !== undefined)
			return 'widget' + Number(args.id);

		return undefined;
	};

	// Only top-level markers the conversation inserted count, and the first one
	// for each change (or the check) wins. A marker the model writes for a
	// change that does not exist, or a second one, renders as nothing.
	const owners = $derived.by(() => {
		const ids = new Set<number>();
		const seen = new Set<string>();

		for (const child of doc.root.children) {
			if (
				typeof child === 'string' ||
				child.kind !== 'directive_leaf'
			)
				continue;

			const args = child.attrs.args as
				| { index?: string; id?: string }
				| undefined;

			const key = owner_key(child.attrs.name, args);

			if (key && !seen.has(key)) {
				seen.add(key);
				ids.add(child.id);
			}
		}

		return ids;
	});

	set_reply_parts({
		changes: () => message.changes,
		command: (index) => message.commands?.[index],
		check: () => message.check,
		widget: (id) => message.widgets?.find((w) => w.id === id),
		view: (index) => message.views?.[index],
		diff_lines: () => max_lines,
		pin: (id) => onpin(id),
		owns: (id) => owners.has(id),
	});
</script>

<Box marginTop={1} flexShrink={0}>
	<Markdown node={doc.root} {theme} {streaming} />
</Box>
