<script lang="ts">
	// Test-only: mounts Markdown with the contexts the app sets.
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		set_directive_data,
		type DirectiveData,
	} from '@svarness/ui';
	import { set_reply_parts, type ReplyParts } from '@svarness/ui';
	import type { Theme } from '@svarness/view';
	import Markdown from '../transcript/markdown.svelte';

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
	// svelte-ignore state_referenced_locally
	set_directive_data(data);

	// svelte-ignore state_referenced_locally
	if (parts) set_reply_parts(parts);
</script>

<Markdown {node} {theme} {streaming} />
