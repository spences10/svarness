import type { NativeProvider } from '../provider.ts';
import { wav_session } from '../wav.ts';

export const native_audio: NativeProvider = {
	id: 'native-audio',
	name: 'Native audio',
	mode: 'native',
	example: 'GPT-6.3 Astra on OpenAI or Codex',
	open(audio) {
		return wav_session((wav) => audio.send(wav));
	},
};
