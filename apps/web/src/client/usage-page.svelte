<script lang="ts">
	import type { ContextBreakdown } from '@svarness/core';
	import {
		type UsageSummary,
		agent_usage_text,
		compact,
		money,
		observability_title,
		scope_label,
		seconds,
		side_usage_text,
		usage_scopes,
		usage_unavailable,
	} from '@svarness/view';
	import { get_app } from './context.ts';
	import ContextParts from './primitives/context-parts.svelte';
	import ToolBars from './tool-bars.svelte';

	const app = get_app();
	const scopes = usage_scopes;

	let data = $state<
		Partial<Record<(typeof scopes)[number], UsageSummary>>
	>({});

	let failed = $state(false);

	// What filled the context of the last request; null before the first.
	let context = $state<ContextBreakdown | null>(null);

	$effect(() => {
		app.revision();

		app.context?.().then(
			(value) => (context = value),
			() => (context = null),
		);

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
	<p><a href="#/observability">{observability_title}</a></p>
	{#if failed}<p class="danger">{usage_unavailable}</p>{/if}
	{#if context}<ContextParts {context} />{/if}
	{#each scopes as scope (scope)}
		{@const usage = data[scope]}
		<section class="card">
			<h2>
				{scope_label(scope)}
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
				{#if usage.side}
					<h3>Side requests</h3>
					<p class="muted">
						{side_usage_text(usage.side)}. Included in the tokens and
						cost above.
					</p>
				{/if}
				{#if usage.agents}
					<h3>Agents</h3>
					<ul class="muted">
						{#each usage.agents as agent (agent.name)}
							<li>{agent_usage_text(agent)}</li>
						{/each}
					</ul>
					<p class="muted">Included in the totals above.</p>
				{/if}
				<h3>Top tools by time</h3>
				<ToolBars tools={usage.tools} />
			{:else}
				<p class="muted">Loading…</p>
			{/if}
		</section>
	{/each}
</main>
