<script lang="ts">
	import {
		fact_colors,
		facts_typed_in,
		splash_size,
		SplashScene,
		typed_facts,
		type SplashFact,
		type ThemeData,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		theme,
		width,
		facts,
		animate = true,
	}: {
		theme: Pick<
			ThemeData,
			| 'background'
			| 'surface'
			| 'border'
			| 'muted'
			| 'accent'
			| 'success'
			| 'warning'
			| 'syntax'
		>;
		// Cells the sign may be across.
		width: number;
		// The lines under the sign.
		facts: readonly SplashFact[];
		// Off: the finished sign and lines straight away, nothing moving.
		animate?: boolean;
	} = $props();

	const { Box, Text, Span, Pixels, reduced_motion } =
		get_primitives();

	const moves = $derived(animate && !reduced_motion());

	// Seconds since the sign was lit, for typing the lines under it.
	let typing = $state(0);

	const typed = $derived(
		typed_facts(facts, moves ? typing : Infinity),
	);

	// One gradient of the theme's colours across the values.
	const value_colors = $derived(fact_colors(facts, theme));
</script>

<!-- Grows to fill the empty conversation, so the sign sits mid-way down. -->
<Box
	alignItems="center"
	justifyContent="center"
	flexGrow={1}
	flexDirection="column"
>
	<Pixels
		columns={width}
		animate={moves}
		more={typing < facts_typed_in(facts)}
		ontick={(seconds) => (typing += seconds)}
		source={(cell) => {
			const size = splash_size(width, cell);

			return size && new SplashScene(size, theme, { animate: moves });
		}}
	/>
	<Box marginTop={1}>
		{#each typed as fact, i (i)}
			<Box flexDirection="row" height={1}>
				<Text pre fg={theme.muted} content={fact.label} />
				<Text pre>
					{#each fact.value as char, column (column)}<Span
							fg={value_colors[column]}>{char}</Span
						>{/each}
				</Text>
			</Box>
		{/each}
	</Box>
</Box>
