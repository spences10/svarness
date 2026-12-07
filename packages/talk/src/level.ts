// How loud a chunk of mono s16 PCM is, as one of eight bar heights
// (0 to 7) over the range speech usually covers.
export function mic_level(pcm: Uint8Array): number {
	const view = new DataView(
		pcm.buffer,
		pcm.byteOffset,
		pcm.byteLength,
	);

	const samples = Math.floor(pcm.byteLength / 2);
	let energy = 0;

	for (let i = 0; i < samples; i++)
		energy += (view.getInt16(i * 2, true) / 32768) ** 2;

	const db = 10 * Math.log10(energy / (samples || 1));

	return Math.max(0, Math.min(7, Math.round((db + 54) / 7)));
}

// The bar for a level, lowest to full.
export const level_bars = '▁▂▃▄▅▆▇█';
