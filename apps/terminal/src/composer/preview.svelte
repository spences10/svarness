<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import { image_tokens, text_tokens } from '@svarness/model';
	import { mention_parts, type Theme } from '@svarness/presentation';
	import UserText from '@svarness/ui/user-text.svelte';
	import Box from '../primitives/box.svelte';
	import Text from '../primitives/text.svelte';

	let {
		text,
		destination,
		images,
		theme,
		width,
		height,
	}: {
		text: string;
		destination: string;
		images: number;
		theme: Theme;
		width: number;
		height: number;
	} = $props();

	const tokens = $derived(text_tokens(text) + images * image_tokens);

	const references = $derived(
		mention_parts(text).filter((part) => part.path).length,
	);

	const details = $derived(
		[
			`~${tokens} tokens`,
			references &&
				`${references} ${references === 1 ? 'reference' : 'references'}`,
			images && `${images} ${images === 1 ? 'image' : 'images'}`,
		]
			.filter(Boolean)
			.join('  '),
	);
</script>

<Box
	{width}
	{height}
	flexShrink={0}
	border
	paddingX={1}
	borderColor={theme.accent}
	titleColor={theme.accent}
	title={clip_label('Preview: ' + destination, width - 5)}
>
	<scrollbox
		flexGrow={1}
		flexBasis={0}
		minHeight={1}
		scrollX={false}
		stickyScroll
		stickyStart="bottom"
	>
		{#if text}
			<UserText {text} {theme} width={width - 5} area="composer" />
		{:else}
			<Text fg={theme.muted} content="Type to preview Markdown…" />
		{/if}
	</scrollbox>
	<Text fg={theme.muted} content={clip_label(details, width - 4)} />
</Box>
