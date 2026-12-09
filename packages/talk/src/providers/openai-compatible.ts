import { destination, type SpeechProvider } from '../provider.ts';
import { wav } from '../wav.ts';
import * as v from 'valibot';

const result_schema = v.object({ text: v.string() });

// The /audio/transcriptions upload OpenAI defined and others copied
// (Groq, OpenRouter, LM Studio, whisper.cpp's server): the recording is
// sent as one WAV file when it ends, and one final result comes back.
// https://platform.openai.com/docs/api-reference/audio/createTranscription

export function transcriptions_url(endpoint: string) {
	return endpoint.replace(/\/+$/, '') + '/audio/transcriptions';
}

function concat(chunks: readonly Uint8Array[]) {
	const out = new Uint8Array(
		chunks.reduce((n, c) => n + c.byteLength, 0),
	);

	let at = 0;

	for (const chunk of chunks) {
		out.set(chunk, at);
		at += chunk.byteLength;
	}

	return out;
}

export const openai_compatible: SpeechProvider = {
	id: 'openai-compatible',
	name: 'OpenAI-compatible',
	streams: false,
	key: 'optional',
	defaults: {
		endpoint: 'https://api.openai.com/v1',
		model: 'whisper-1',
	},
	// OpenAI's own key only goes to OpenAI, never to another endpoint.
	env_keys: (endpoint) =>
		destination(endpoint) === 'api.openai.com'
			? ['OPENAI_API_KEY']
			: [],
	open(config, on) {
		let chunks: Uint8Array[] = [];
		const controller = new AbortController();

		async function upload() {
			const audio = concat(chunks);
			chunks = [];

			if (!audio.byteLength) return;
			const form = new FormData();
			form.set(
				'file',
				new Blob([wav(audio)], { type: 'audio/wav' }),
				'speech.wav',
			);
			form.set('model', config.model);
			form.set('response_format', 'json');

			const response = await fetch(
				transcriptions_url(config.endpoint),
				{
					method: 'POST',
					body: form,
					signal: controller.signal,
					headers: config.key
						? { authorization: `Bearer ${config.key}` }
						: {},
				},
			);

			if (!response.ok)
				throw new Error(
					`${destination(config.endpoint)} answered ${response.status} ${response.statusText}.`,
				);
			const body = v.safeParse(result_schema, await response.json());

			if (!body.success)
				throw new Error(
					`${destination(config.endpoint)} sent no transcript.`,
				);
			on.transcript({ text: body.output.text.trim(), final: true });
		}

		return {
			send(pcm) {
				chunks.push(pcm);
			},
			async finish() {
				try {
					await upload();
				} catch (error) {
					if (controller.signal.aborted) return;
					on.error(
						error instanceof Error
							? error.message
							: 'Transcription failed.',
					);
				}
			},
			cancel() {
				chunks = [];
				controller.abort();
			},
		};
	},
};
