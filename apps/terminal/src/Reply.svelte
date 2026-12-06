<script lang="ts">
	import type { ChatMessage } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import type { Theme } from '@svarness/view';
	import { untrack } from 'svelte';
	import { set_reply_parts } from './directives/context';
	import Markdown from './Markdown.svelte';

	let {
		message,
		streaming,
		theme,
		max_lines = Infinity,
	}: {
		message: ChatMessage;
		streaming: boolean;
		theme: Theme;
		max_lines?: number;
	} = $props();

	// One document per reply: it takes only the new suffix while the text grows.
	const doc = new MarkdownDocument();

	$effect.pre(() => {
		const current = message.text;
		const done = !streaming;
		untrack(() => doc.sync(current, done));
	});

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
			const args = child.attrs.args as { index?: string } | undefined;

			const args_id = (
				child.attrs.args as { id?: string } | undefined
			)?.id;

			const key =
				child.attrs.name === 'change' && args?.index !== undefined
					? 'change' + Number(args.index)
					: child.attrs.name === 'check'
						? 'check'
						: child.attrs.name === 'widget' && args_id !== undefined
							? 'widget' + Number(args_id)
							: child.attrs.name === 'view' &&
								  args?.index !== undefined
								? 'view' + Number(args.index)
								: undefined;

			if (key && !seen.has(key)) {
				seen.add(key);
				ids.add(child.id);
			}
		}

		return ids;
	});

	set_reply_parts({
		changes: () => message.changes,
		check: () => message.check,
		widget: (id) => message.widgets?.find((w) => w.id === id),
		view: (index) => message.views?.[index],
		diff_lines: () => max_lines,
		owns: (id) => owners.has(id),
	});
</script>

<box marginTop={1} flexShrink={0}>
	<Markdown node={doc.root} {theme} {streaming} />
</box>
