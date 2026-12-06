<script lang="ts">
	import type { UsageSummary } from '../wire';
	import { get_app } from './context';
	import { compact, money, seconds } from '@svarness/view';
	import ToolBars from './tool-bars.svelte';

	const app = get_app();
	const scopes = ['session', 'workspace'] as const;

	let data = $state<
		Partial<Record<(typeof scopes)[number], UsageSummary>>
	>({});

	let failed = $state(false);

	$effect(() => {
		app.revision();

		for (const scope of scopes)
			app.usage(scope).then(
				(value) => {
					data[scope] = value;
					failed = false;
				},
				() => (failed = true),
			);
	});
</script>

<main class="usage-page">
	<h1>Usage</h1>
	{#if failed}<p class="danger">Usage is not available.</p>{/if}
	{#each scopes as scope (scope)}
		{@const usage = data[scope]}
		<section class="card">
			<h2>
				{scope === 'session' ? 'This session' : 'This workspace'}
			</h2>
			{#if usage}
				{@const t = usage.totals}
				<dl class="totals">
					<div>
						<dt>Turns</dt>
						<dd>{t.turns}</dd>
					</div>
					<div>
						<dt>Requests</dt>
						<dd>{t.requests}</dd>
					</div>
					<div>
						<dt>Tool calls</dt>
						<dd>
							{t.tools}{t.tool_errors
								? ` (${t.tool_errors} failed)`
								: ''}
						</dd>
					</div>
					<div>
						<dt>Tokens in</dt>
						<dd>{compact(t.input_tokens)}</dd>
					</div>
					<div>
						<dt>Tokens out</dt>
						<dd>{compact(t.output_tokens)}</dd>
					</div>
					<div>
						<dt>Cache reads</dt>
						<dd>{compact(t.cache_read_tokens)}</dd>
					</div>
					<div>
						<dt>Cost</dt>
						<dd>{t.cost_usd ? money(t.cost_usd) : '–'}</dd>
					</div>
					<div>
						<dt>Time</dt>
						<dd>{seconds(t.duration_ms)}</dd>
					</div>
				</dl>
				<h3>Top tools by time</h3>
				<ToolBars tools={usage.tools} />
			{:else}
				<p class="muted">Loading…</p>
			{/if}
		</section>
	{/each}
</main>
