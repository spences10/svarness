<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { UsageSummary } from '../../wire';
	import { get_app } from '../context';
	import { compact, money, seconds } from '../format';

	let { args }: { args: DirectiveArgs } = $props();

	const app = get_app();
	const scope = $derived(
		args.scope === 'workspace' ? 'workspace' : 'session',
	);
	let usage = $state<UsageSummary>();
	let failed = $state(false);
	// Reading the revision makes this re-read when a turn finishes.
	$effect(() => {
		app.revision();
		app.usage(scope).then(
			(value) => {
				usage = value;
				failed = false;
			},
			() => (failed = true),
		);
	});
</script>

{#if usage}
	{@const t = usage.totals}
	<p class="usage">
		<span class="muted"
			>{scope === 'session' ? 'This session' : 'This workspace'} ·</span
		>
		{t.turns}
		{t.turns === 1 ? 'turn' : 'turns'} · {t.requests}
		{t.requests === 1 ? 'request' : 'requests'} · {t.tools} tool calls ·
		{compact(t.input_tokens)} in / {compact(t.output_tokens)} out{t.cost_usd
			? ' · ' + money(t.cost_usd)
			: ''} · {seconds(t.duration_ms)}
	</p>
{:else}
	<p class="muted">
		{failed ? 'Usage is not available.' : 'Loading usage…'}
	</p>
{/if}
