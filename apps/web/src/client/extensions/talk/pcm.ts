import { sample_rate } from '@svarness/talk/socket';

// Float samples at `rate` as the mono s16 little-endian PCM the speech
// providers take, at sample_rate. Each output sample is the mean of the
// input samples it spans, which also filters what is too high to keep.
export function to_pcm(
	samples: Float32Array,
	rate: number,
): Uint8Array<ArrayBuffer> {
	const step = rate / sample_rate;
	const count = Math.floor(samples.length / step);
	const out = new DataView(new ArrayBuffer(count * 2));

	for (let i = 0; i < count; i++) {
		const from = Math.floor(i * step);
		const to = Math.max(from + 1, Math.floor((i + 1) * step));
		let sum = 0;

		for (let j = from; j < to; j++) sum += samples[j];
		const value = Math.max(-1, Math.min(1, sum / (to - from)));
		out.setInt16(i * 2, Math.round(value * 32767), true);
	}

	return new Uint8Array(out.buffer);
}
