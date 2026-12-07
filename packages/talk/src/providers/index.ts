import type { SpeechProvider } from '../provider';
import { deepgram } from './deepgram';
import { openai_compatible } from './openai-compatible';

// Every adapter, one per wire protocol. A new protocol is a file here and
// a line in this list; the talk core and both apps read only this list.
export const speech_providers: readonly SpeechProvider[] = [
	deepgram,
	openai_compatible,
];
