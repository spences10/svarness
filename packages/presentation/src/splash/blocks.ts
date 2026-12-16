export function halve_rows(
	pixels: Uint8Array,
	width: number,
	height: number,
): Uint8Array {
	const row = width * 4;
	const half = new Uint8Array(row * Math.floor(height / 2));

	for (let y = 0; y < half.length / row; y++)
		for (let x = 0; x < row; x++)
			half[y * row + x] =
				(pixels[2 * y * row + x] + pixels[(2 * y + 1) * row + x]) >>
				1;

	return half;
}
