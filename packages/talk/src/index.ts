export {
	destination,
	is_local,
	sample_rate,
	type SpeechConfig,
	type SpeechHandlers,
	type SpeechProvider,
	type SpeechSession,
	type Transcript,
} from './provider';

export { speech_providers } from './providers';

export type { Recorder, Recording } from './recorder';

export {
	Talk,
	type Dictation,
	type SetupChoice,
	type TalkStatus,
} from './talk';

export { HoldSpace, type SpaceEvent } from './hold-space';

export { LiveTranscript } from './live-transcript';

export { level_bars, mic_level } from './level';

export {
	open_talk_socket,
	type TalkSocketEvent,
	type TalkWebState,
} from './socket';

export { talk_keys } from './store';
