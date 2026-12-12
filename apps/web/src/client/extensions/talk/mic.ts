import { to_pcm } from './pcm.ts';

export type Capture = { stop(): void };

// Records the default microphone and hands over mono s16 PCM at the
// speech providers' rate, about every 40 ms. Asks for permission the
// first time; rejects when it is refused or there is no microphone.
export async function capture_mic(
	data: (pcm: Uint8Array<ArrayBuffer>) => void,
): Promise<Capture> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			channelCount: 1,
			echoCancellation: true,
			noiseSuppression: true,
		},
	});

	const context = new AudioContext();
	const source = context.createMediaStreamSource(stream);
	// Deprecated in favour of AudioWorklet, which needs its own module
	// served and built beside app.js; this still runs in every browser.
	const node = context.createScriptProcessor(2048, 1, 1);

	node.onaudioprocess = (event) =>
		data(
			to_pcm(event.inputBuffer.getChannelData(0), context.sampleRate),
		);
	source.connect(node);
	// It only runs while connected to the output; it writes silence there.
	node.connect(context.destination);

	return {
		stop() {
			node.onaudioprocess = null;
			node.disconnect();
			source.disconnect();

			for (const track of stream.getTracks()) track.stop();
			void context.close();
		},
	};
}
