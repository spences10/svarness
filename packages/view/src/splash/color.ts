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
