import {
	sample_rate,
	type SpeechHandlers,
	type SpeechProvider,
	type SpeechSession,
} from '../provider.ts';
import * as v from 'valibot';

// Deepgram's live API: a websocket that takes raw PCM and returns interim
// and final results. https://developers.deepgram.com/docs/live-streaming-audio

// Binary frames and messages that are not results fail this and are ignored.
const deepgram_message = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({
		type: v.optional(v.string()),
		is_final: v.optional(v.boolean()),
		channel: v.optional(
			v.object({
				alternatives: v.optional(
					v.array(v.object({ transcript: v.optional(v.string()) })),
				),
			}),
		),
	}),
);

export function listen_url(endpoint: string, model: string) {
	const url = new URL(endpoint);

	for (const [name, value] of Object.entries({
		model,
		encoding: 'linear16',
		sample_rate: String(sample_rate),
		channels: '1',
		smart_format: 'true',
		interim_results: 'true',
	}))
		url.searchParams.set(name, value);

	return url.toString();
}

// How long finish() waits for the service to close after the audio ends.
const close_ms = 10_000;

function open(
	config: { endpoint: string; model: string; key?: string },
	on: SpeechHandlers,
): SpeechSession {
	const socket = new WebSocket(
		listen_url(config.endpoint, config.model),
		['token', config.key ?? ''],
	);

	socket.binaryType = 'arraybuffer';
	let pending: Uint8Array<ArrayBuffer>[] = [];
	let done = false;
	let finishing = false;
	let closed: () => void = () => {};

	const ended = new Promise<void>((resolve) => (closed = resolve));

	const stop = (message?: string) => {
		if (done) return;
		done = true;
		pending = [];

		if (message) on.error(message);
		socket.close();
		closed();
	};

	const close_stream = () =>
		socket.send(JSON.stringify({ type: 'CloseStream' }));

	socket.onopen = () => {
		for (const chunk of pending) socket.send(chunk);
		pending = [];

		if (finishing) close_stream();
	};

	socket.onmessage = (event) => {
		const parsed = v.safeParse(deepgram_message, event.data);

		if (!parsed.success) return;
		const message = parsed.output;

		if (message.type === 'Error')
			return stop('Deepgram rejected the audio stream.');
		const text = message.channel?.alternatives?.[0]?.transcript;

		if (message.is_final !== undefined && text !== undefined)
			on.transcript({ text: text.trim(), final: message.is_final });
	};

	socket.onerror = () =>
		stop(
			'Deepgram connection failed. Check the key with /talk status.',
		);
	socket.onclose = () => stop();

	return {
		send(pcm) {
			if (done || finishing) return;

			if (socket.readyState === WebSocket.OPEN) socket.send(pcm);
			else pending.push(pcm);
		},
		finish() {
			if (!done && !finishing) {
				finishing = true;

				if (socket.readyState === WebSocket.OPEN) close_stream();
				setTimeout(() => stop(), close_ms);
			}

			return ended;
		},
		cancel: () => stop(),
	};
}

export const deepgram: SpeechProvider = {
	id: 'deepgram',
	name: 'Deepgram',
	streams: true,
	key: 'required',
	defaults: {
		endpoint: 'wss://api.deepgram.com/v1/listen',
		model: 'nova-3',
	},
	env_keys: () => ['DEEPGRAM_API_KEY'],
	open,
};
