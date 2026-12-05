<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import {
		scope_label,
		usage_totals_text,
		type Theme,
	} from '@sth/view';
	import { directive_data } from './context';

	let { args, theme }: { args: DirectiveArgs; theme: Theme } =
		$props();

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
	{@const t = usage.totals}
	<text flexShrink={0} fg={theme.text} wrapMode="word"
		><span fg={theme.muted}>{scope_label(scope)} ·</span>
		{usage_totals_text(t)}</text
	>
{:else}
	<text flexShrink={0} fg={theme.muted}>Usage is not available.</text>
{/if}
