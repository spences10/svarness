<script lang="ts">
	// Test-only: a reply drawn with the page's primitives, as the transcript does.
	import { set_primitives } from '@svarness/ui';
	import Reply from '@svarness/ui/reply.svelte';
	import { css_code_colors } from '@svarness/view';
	import type { WireMessage } from '../../wire/index.ts';
	import { web_primitives } from '../primitives/index.ts';

	let {
		message,
		streaming,
	}: { message: WireMessage; streaming: boolean } = $props();

	set_primitives(web_primitives());
</script>

<Reply {message} {streaming} theme={css_code_colors} />
