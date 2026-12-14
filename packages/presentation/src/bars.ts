// A bar `width` cells wide filled to `fraction` (0..1), padded with ░. Whole
// cells only: a partial block (▌) leaves the rest of its cell in the
// background colour, which showed as a dark sliver before the ░ padding.
export function bar(fraction: number, width: number) {
	const full = Math.round(Math.min(1, Math.max(0, fraction)) * width);

	return '█'.repeat(full) + '░'.repeat(Math.max(0, width - full));
}

const ticks = '▁▂▃▄▅▆▇█';

export function sparkline(values: readonly number[]) {
	if (!values.length) return '';
	const low = Math.min(...values);
	const high = Math.max(...values);

	return values
		.map(
			(v) =>
				ticks[
					high === low
						? 3
						: Math.round(((v - low) / (high - low)) * 7)
				],
		)
		.join('');
}
