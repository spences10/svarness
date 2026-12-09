<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import { bar, type ThemeColors } from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Text, Span } = get_primitives();

	const value = $derived(Number(args.value));
	const max = $derived(Number(args.max));

	const fraction = $derived(
		max > 0 ? Math.min(1, Math.max(0, value / max)) : 0,
	);

	const label = $derived(args.label ? String(args.label) : '');
</script>

<Text fg={theme.text} pre
	>{#if label}<Span fg={theme.muted}>{label + '  '}</Span>{/if}<Span
		fg={fraction >= 1 ? theme.success : theme.accent}
		>{bar(fraction, 20)}</Span
	>{' ' + Math.round(fraction * 100) + '%'}</Text
>
