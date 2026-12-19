<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		skill_loaded_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import { bordered_frame, get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Box, Text, Span } = get_primitives();
</script>

<Box {...bordered_frame(theme.accent, theme)}>
	<Text fg={theme.accent}>
		<Span bold>{skill_loaded_text}</Span>
		<Span fg={theme.muted}>{String(args.name ?? '')}</Span>
	</Text>
</Box>
