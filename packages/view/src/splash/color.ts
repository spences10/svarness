// Colours as 0 to 1 channels, for adding light.
export type Rgb = readonly [number, number, number];

export function rgb(hex: string): Rgb {
	const match = /^#([0-9a-f]{6})$/i.exec(hex);

	if (!match) return [1, 1, 1];
	const value = Number.parseInt(match[1], 16);

	return [
		((value >> 16) & 255) / 255,
		((value >> 8) & 255) / 255,
		(value & 255) / 255,
	];
}

const hex = ([r, g, b]: Rgb) =>
	'#' +
	[r, g, b]
		.map((channel) =>
			Math.round(channel * 255)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('');

// `count` colours running evenly from the first of `stops` to the last,
// as #rrggbb.
export function gradient(
	stops: readonly string[],
	count: number,
): string[] {
	const colors = stops.map(rgb);

	return Array.from({ length: count }, (_, i) => {
		const at =
			count > 1 ? (i / (count - 1)) * (colors.length - 1) : 0;

		const from = colors[Math.min(Math.floor(at), colors.length - 2)];

		const to =
			colors[Math.min(Math.floor(at) + 1, colors.length - 1)];

		const part = at - Math.floor(at);

		return hex([
			from[0] + (to[0] - from[0]) * part,
			from[1] + (to[1] - from[1]) * part,
			from[2] + (to[2] - from[2]) * part,
		]);
	});
}
