<script lang="ts">
	// Test-only: mounts Markdown with the contexts the app sets.
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		set_directive_data,
		set_primitives,
		set_reply_parts,
		type DirectiveData,
		type ReplyParts,
	} from '@svarness/ui';
	import Markdown from '@svarness/ui/markdown.svelte';
	import type { Theme } from '@svarness/presentation';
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

	// The test mounts once with fixed data.
	set_primitives(terminal_primitives());

	// svelte-ignore state_referenced_locally
	set_directive_data(data);

	// svelte-ignore state_referenced_locally
	if (parts) set_reply_parts(parts);
</script>

<Markdown {node} {theme} {streaming} />
