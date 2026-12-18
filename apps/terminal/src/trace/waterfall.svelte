<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import type { TraceSpan } from '@svarness/domain';
	import { get_primitives } from '@svarness/ui';
	import {
		money,
		span_time_text,
		time_bar,
		type Theme,
	} from '@svarness/presentation';

	let {
		span,
		from,
		to,
		width,
		theme,
		active = false,
		last,
		onclick,
		cost = false,
	}: {
		span: TraceSpan;
		from: number;
		to: number;
		width: number;
		theme: Theme;
		active?: boolean;
		last: boolean;
		onclick: () => void;
		cost?: boolean;
	} = $props();

	const { Text, Span, text_width } = get_primitives();

	const tone = $derived.by(() => {
		if (span.failed) return theme.danger;

		if (span.ended_at === null) return theme.warning;

		if (span.kind === 'request') return theme.accent;

		return span.kind === 'tool' ? theme.success : theme.text;
	});

	const metric = $derived.by(() => {
		if (cost && span.cost_usd !== null) return money(span.cost_usd);

		return span_time_text(span.duration_ms);
	});

	const cells = $derived(Math.max(1, Math.floor(width * 0.31)));
	const label_width = $derived(Math.max(1, width - cells - 13));

	const label = $derived.by(() => {
		const kind =
			(label_width >= 21 || span.kind === 'request') &&
			span.kind !== 'check'
				? `${span.kind}  `
				: '';

		const name = clip_label(
			`${kind}${span.failed ? '✗ ' : ''}${span.name}`,
			label_width,
		);

		return name + ' '.repeat(label_width - text_width(name));
	});

	const place = $derived(
		time_bar(span.started_at, span.ended_at, from, to),
	);

	const left = $derived(Math.floor((place.left * cells) / 100));

	const size = $derived(
		Math.min(
			cells - left,
			Math.max(1, Math.round((place.width * cells) / 100)),
		),
	);
</script>

<Text
	pre
	{onclick}
	fg={theme.muted}
	bg={active ? theme.background : undefined}
>
	<Span fg={theme.accent}>{active ? '›' : ' '}</Span><Span>
		{last ? '╰─ ' : '├─ '}
	</Span><Span fg={span.failed ? tone : theme.text} bold={active}>
		{label}
	</Span><Span>{' ' + '─'.repeat(left)}</Span><Span fg={tone}>
		{(span.ended_at === null ? '▒' : '━').repeat(size)}
	</Span><Span>{'─'.repeat(cells - left - size)}</Span><Span
		fg={tone}
	>
		{clip_label(metric, 8).padStart(8)}
	</Span>
</Text>
