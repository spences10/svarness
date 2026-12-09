import type { SpeechProvider } from '../provider.ts';
import { deepgram } from './deepgram.ts';
import { openai_compatible } from './openai-compatible.ts';

// Every adapter, one per wire protocol. A new protocol is a file here and
// a line in this list; the talk core and both apps read only this list.
export const speech_providers: readonly SpeechProvider[] = [
	deepgram,
	openai_compatible,
];
