<script lang="ts">
	import { get_primitives } from './primitives';
	import { text_of, view_theme } from './views';

	let {
		kind,
		title,
		text,
	}: { kind?: unknown; title?: unknown; text?: unknown } = $props();

	const { Box, Text } = get_primitives();
	const theme = view_theme();

	const color = $derived(
		kind === 'tip'
			? theme().success
			: kind === 'warning'
				? theme().warning
				: kind === 'danger'
					? theme().danger
					: theme().accent,
	);

	const heading = $derived(
		text_of(title) ||
			(kind === 'tip'
				? 'Tip'
				: kind === 'warning'
					? 'Warning'
					: kind === 'danger'
						? 'Danger'
						: 'Info'),
	);
</script>

<Box
	flexShrink={0}
	border={['left']}
	borderColor={color}
	paddingX={1}
	backgroundColor={theme().surface}
>
	<Text fg={color} bold content={heading} />
	{#if text_of(text)}<Text
			fg={theme().text}
			content={text_of(text)}
		/>{/if}
</Box>
