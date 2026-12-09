import { sample_rate } from './provider.ts';

// A WAV file around mono s16 PCM, for services that take an upload.
export function wav(
	pcm: Uint8Array,
	rate = sample_rate,
): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(44 + pcm.byteLength);
	const view = new DataView(out.buffer);

	const ascii = (at: number, text: string) => {
		for (let i = 0; i < text.length; i++)
			view.setUint8(at + i, text.charCodeAt(i));
	};

	ascii(0, 'RIFF');
	view.setUint32(4, 36 + pcm.byteLength, true);
	ascii(8, 'WAVE');
	ascii(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, rate, true);
	view.setUint32(28, rate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ascii(36, 'data');
	view.setUint32(40, pcm.byteLength, true);
	out.set(pcm, 44);

	return out;
}
