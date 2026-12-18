import type { TalkProvider } from '../provider.ts';
import { deepgram } from './deepgram.ts';
import { native_audio } from './native-audio.ts';
import { openai_compatible } from './openai-compatible.ts';

export const talk_providers: readonly TalkProvider[] = [
	deepgram,
	openai_compatible,
	native_audio,
];
