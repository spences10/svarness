<script lang="ts">
	import { peer_unread_text, type CodeColors } from '@svarness/view';
	import ClickRow from './click-row.svelte';
	import { get_primitives } from './primitives.ts';

	let { peer, theme }: { peer: string; theme: CodeColors } = $props();
	const { Box, Text } = get_primitives();

	// PeerInbox.notice JSON-quotes each name and body: one line per letter.
	const count = $derived(peer.split('\n').length);
</script>

<Box role="status" marginTop={1} flexShrink={0}>
	<ClickRow summary={peer_unread_text(count)} {theme}>
		<Text fg={theme.text} content={peer} pre wrap />
	</ClickRow>
</Box>
