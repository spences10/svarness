<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { UsageSummary } from '../../wire';
	import { get_app } from '../context';
	import { scope_label, usage_totals_text } from '@sth/view';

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
		<span class="muted">{scope_label(scope)} ·</span>
		{usage_totals_text(t)}
	</p>
{:else}
	<p class="muted">
		{failed ? 'Usage is not available.' : 'Loading usage…'}
	</p>
{/if}
