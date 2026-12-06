const eighth_blocks = ' ▏▎▍▌▋▊▉█';

// A bar `width` cells wide filled to `fraction` (0..1), padded with ░.
export function bar(fraction: number, width: number) {
	const eighths = Math.round(
		Math.min(1, Math.max(0, fraction)) * width * 8,
	);

	const full = Math.floor(eighths / 8);
	const part = eighths % 8;
	const shown = '█'.repeat(full) + (part ? eighth_blocks[part] : '');

	return (
		shown + '░'.repeat(Math.max(0, width - full - (part ? 1 : 0)))
	);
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
