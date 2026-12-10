<script lang="ts">
	import type { TraceSpanDetail } from '@svarness/core';
	import {
		compact,
		money,
		span_output_cut_text,
		span_unfinished_text,
	} from '@svarness/view';
	import HighlightedCode from '../transcript/highlighted-code.svelte';
	import {
		clock_text,
		output_language,
		span_time_text,
	} from './model.ts';

	// What one span stored: arguments, error text, exit code, tokens, cost
	// and output.
	let { span }: { span: TraceSpanDetail } = $props();

	const language = $derived(
		output_language(span.name, span.arguments),
	);

	const tokens = $derived(
		span.input_tokens === null
			? ''
			: `${compact(span.input_tokens)} in · ${compact(span.output_tokens ?? 0)} out · ${compact(span.cache_read_tokens ?? 0)} cache read`,
	);
</script>

<article class="trace-detail" aria-label="Span {span.name}">
	<h2 class:danger={span.failed}>
		{span.failed ? '✗ ' : ''}{span.name}
		<span class="muted"
			>{span.kind === 'tool' ? 'tool call' : 'model request'}</span
		>
	</h2>
	<dl class="totals">
		<div>
			<dt>Started</dt>
			<dd>{clock_text(span.started_at)}</dd>
		</div>
		<div>
			<dt>Time</dt>
			<dd>{span_time_text(span.duration_ms)}</dd>
		</div>
		{#if span.exit_code !== null}
			<div>
				<dt>Exit code</dt>
				<dd class:danger={span.exit_code !== 0}>{span.exit_code}</dd>
			</div>
		{/if}
		{#if span.provider}
			<div>
				<dt>Model</dt>
				<dd>{span.provider} / {span.model}</dd>
			</div>
		{/if}
		{#if span.stop_reason}
			<div>
				<dt>Stopped</dt>
				<dd>{span.stop_reason}</dd>
			</div>
		{/if}
		{#if tokens}
			<div>
				<dt>Tokens</dt>
				<dd>{tokens}</dd>
			</div>
		{/if}
		{#if span.cost_usd !== null}
			<div>
				<dt>Cost</dt>
				<dd>{span.cost_usd ? money(span.cost_usd) : '–'}</dd>
			</div>
		{/if}
	</dl>
	{#if span.ended_at === null}
		<p class="muted">{span_unfinished_text}</p>
	{/if}
	{#if span.error_text}
		<h3>Error</h3>
		<pre class="trace-text danger">{span.error_text}</pre>
	{/if}
	{#if span.arguments}
		<h3>Arguments</h3>
		<pre class="trace-text"><HighlightedCode
				code={span.arguments}
				language="json"
			/></pre>
	{/if}
	{#if span.output !== null && span.output !== span.error_text}
		<h3>Output</h3>
		<pre class="trace-text"><HighlightedCode
				code={span.output}
				{language}
			/></pre>
	{/if}
	{#if span.truncated}
		<p class="muted">{span_output_cut_text}</p>
	{/if}
</article>
