// Colours as 0 to 1 channels, for mixing and adding light.
export type Rgb = [number, number, number];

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

export const mix = (a: Rgb, b: Rgb, amount: number): Rgb => [
	a[0] + (b[0] - a[0]) * amount,
	a[1] + (b[1] - a[1]) * amount,
	a[2] + (b[2] - a[2]) * amount,
];

// The colour at a point on a looping gradient, 0 to 1.
export function gradient(stops: readonly Rgb[], at: number): Rgb {
	const scaled = (((at % 1) + 1) % 1) * stops.length;
	const index = Math.floor(scaled);

	return mix(
		stops[index],
		stops[(index + 1) % stops.length],
		scaled - index,
	);
}
