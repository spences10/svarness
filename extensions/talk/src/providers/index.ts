import type { SpeechProvider } from '../provider.ts';
import { deepgram } from './deepgram.ts';
import { openai_compatible } from './openai-compatible.ts';

export const speech_providers: readonly SpeechProvider[] = [
	deepgram,
	openai_compatible,
];
