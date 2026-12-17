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
