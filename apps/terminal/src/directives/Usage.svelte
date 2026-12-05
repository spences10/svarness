<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import { compact, money } from '../commands';
	import type { Theme } from '../theme';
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
		><span fg={theme.muted}
			>{scope === 'session' ? 'This session' : 'This workspace'} ·</span
		>
		{t.turns}
		{t.turns === 1 ? 'turn' : 'turns'} · {t.requests}
		{t.requests === 1 ? 'request' : 'requests'} · {t.tools} tool calls ·
		{compact(t.input_tokens)} in / {compact(t.output_tokens)} out{t.cost_usd
			? ' · ' + money(t.cost_usd)
			: ''} · {(t.duration_ms / 1000).toFixed(1)}s</text
	>
{:else}
	<text flexShrink={0} fg={theme.muted}>Usage is not available.</text>
{/if}
