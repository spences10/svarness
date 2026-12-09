<script lang="ts">
	import { get_primitives } from './primitives.ts';
	import { text_of, view_theme } from './views.ts';

	let {
		kind,
		title,
		text,
	}: { kind?: unknown; title?: unknown; text?: unknown } = $props();

	const { Box, Text } = get_primitives();
	const theme = view_theme();

	const color = $derived.by(() => {
		if (kind === 'tip') return theme().success;

		if (kind === 'warning') return theme().warning;

		if (kind === 'danger') return theme().danger;

		return theme().accent;
	});

	const heading = $derived.by(() => {
		const given = text_of(title);

		if (given) return given;

		if (kind === 'tip') return 'Tip';

		if (kind === 'warning') return 'Warning';

		return kind === 'danger' ? 'Danger' : 'Info';
	});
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
