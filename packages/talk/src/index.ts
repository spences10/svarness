export {
	destination,
	is_local,
	sample_rate,
	type SpeechConfig,
	type SpeechHandlers,
	type SpeechProvider,
	type SpeechSession,
	type Transcript,
} from './provider.ts';

export { speech_providers } from './providers/index.ts';

export type { Recorder, Recording } from './recorder.ts';

export {
	Talk,
	type Dictation,
	type SetupChoice,
	type TalkStatus,
} from './talk.ts';

export { HoldSpace, type SpaceEvent } from './hold-space.ts';

export { LiveTranscript } from './live-transcript.ts';

export { level_bars, mic_level } from './level.ts';

export {
	open_talk_socket,
	type TalkSocketEvent,
	type TalkWebState,
} from './socket.ts';

export { talk_keys } from './store.ts';
