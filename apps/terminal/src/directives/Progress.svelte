<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { Theme } from '../theme';
	import { bar } from './bars';

	let { args, theme }: { args: DirectiveArgs; theme: Theme } =
		$props();

	const value = $derived(Number(args.value));
	const max = $derived(Number(args.max));
	const fraction = $derived(
		max > 0 ? Math.min(1, Math.max(0, value / max)) : 0,
	);
	const label = $derived(args.label ? String(args.label) : '');
</script>

<text flexShrink={0} fg={theme.text} whiteSpace="pre"
	>{#if label}<span fg={theme.muted}>{label + '  '}</span>{/if}<span
		fg={fraction >= 1 ? theme.success : theme.accent}
		>{bar(fraction, 20)}</span
	>{' ' + Math.round(fraction * 100) + '%'}</text
>
