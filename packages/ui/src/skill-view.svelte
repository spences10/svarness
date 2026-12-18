<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		skill_loaded_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Box, Text, Span } = get_primitives();
</script>

<Box
	border={['left']}
	borderColor={theme.accent}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<Text fg={theme.accent}>
		<Span bold>{skill_loaded_text}</Span>
		<Span fg={theme.muted}>{String(args.name ?? '')}</Span>
	</Text>
</Box>
