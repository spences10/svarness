<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import type { Theme } from '@svarness/presentation';
	import {
		set_directive_data,
		set_primitives,
		set_reply_parts,
		type DirectiveData,
		type ReplyParts,
	} from '@svarness/ui';
	import { set_fold_state } from '@svarness/ui/folds';
	import Markdown from '@svarness/ui/markdown.svelte';
	import { untrack } from 'svelte';
	import { terminal_primitives } from '../primitives/index.ts';

	let {
		node,
		theme,
		streaming = false,
		data = {},
		parts,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
		data?: DirectiveData;
		parts?: ReplyParts;
	} = $props();

	set_primitives(terminal_primitives());

	untrack(() => {
		set_directive_data(data);
		set_fold_state({ all: () => undefined, compact: () => false });

		if (parts) set_reply_parts(parts);
	});
</script>

<Markdown {node} {theme} {streaming} />
