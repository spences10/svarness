<script lang="ts">
	import type { AppServices } from '@svarness/app/services';
	import type { TraceSpan } from '@svarness/domain';
	import { get_primitives } from '@svarness/ui';
	import {
		clock_text,
		money,
		output_language,
		span_not_found_text,
		span_output_cut_text,
		span_time_text,
		span_unfinished_text,
		tokens_text,
		type Theme,
	} from '@svarness/view';
	import SidePanel from '../primitives/side-panel.svelte';
	import SourceText from '../primitives/source-text.svelte';

	let {
		theme,
		services,
		id,
		span,
		onclose,
	}: {
		theme: Theme;
		services?: AppServices;
		id: number;
		span?: TraceSpan;
		onclose: () => void;
	} = $props();

	const { Text } = get_primitives();

	// Re-read an open call when it ends, not when unrelated events arrive.
	const ended = $derived(span?.ended_at);

	const detail = $derived.by(() => {
		void ended;

		try {
			return services?.trace_span?.(undefined, id);
		} catch {
			return undefined;
		}
	});
</script>

<SidePanel
	{theme}
	{onclose}
	title="Trace details"
	footer="↑↓ scroll · PgUp/PgDn · Esc back"
>
	{#if detail}
		<Text fg={theme.accent} bold wrap content={detail.name} />
		<Text
			fg={theme.muted}
			wrap
			content={`Prompt ${detail.turn_ordinal + 1} · ${clock_text(detail.started_at)} · ${span_time_text(detail.duration_ms)}`}
		/>
		{#if detail.ended_at === null}
			<Text fg={theme.warning} wrap content={span_unfinished_text} />
		{/if}
		{#if detail.exit_code !== null}
			<Text
				fg={theme.text}
				content={`Exit code ${detail.exit_code}`}
			/>
		{/if}
		{#if detail.kind === 'request'}
			<Text
				fg={theme.text}
				wrap
				content={[
					detail.provider,
					detail.stop_reason,
					tokens_text(
						detail.input_tokens ?? 0,
						detail.output_tokens ?? 0,
					),
					detail.cost_usd && money(detail.cost_usd),
				]
					.filter(Boolean)
					.join(' · ')}
			/>
		{/if}
		{#if detail.error_text}
			<Text fg={theme.danger} wrap pre content={detail.error_text} />
		{/if}
		{#if detail.arguments}
			<Text
				fg={theme.accent}
				content={detail.kind === 'check' ? 'Command' : 'Arguments'}
			/>
			<SourceText
				text={detail.arguments}
				language={detail.kind === 'check' ? undefined : 'json'}
				{theme}
			/>
		{/if}
		{#if detail.output !== null && detail.output !== detail.error_text}
			<Text fg={theme.accent} content="Output" />
			<SourceText
				text={detail.output}
				language={output_language(detail.name, detail.arguments)}
				{theme}
			/>
		{/if}
		{#if detail.truncated}
			<Text fg={theme.warning} wrap content={span_output_cut_text} />
		{/if}
	{:else}
		<Text fg={theme.warning} wrap content={span_not_found_text} />
	{/if}
</SidePanel>
