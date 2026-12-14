<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		scope_label,
		usage_unavailable,
		usage_totals_text,
		type ThemeColors,
	} from '@svarness/presentation';
	import { directive_data } from './data.ts';
	import { get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Text, Span } = get_primitives();

	const data = directive_data();

	const scope = $derived(
		args.scope === 'workspace' ? 'workspace' : 'session',
	);

	// Reading the revision makes this re-read when a turn finishes.
	const usage = $derived.by(() => {
		data.revision?.();

		try {
			return data.usage?.(scope);
		} catch {
			return undefined;
		}
	});
</script>

{#if usage}
	<Text fg={theme.text}
		><Span fg={theme.muted}>{scope_label(scope)} ·</Span>
		{usage_totals_text(usage.totals)}</Text
	>
{:else}
	<Text fg={theme.muted} content={usage_unavailable} />
{/if}
