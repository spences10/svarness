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

export {
	register_talk,
	talk_command_info,
	talk_registration,
} from './commands.ts';

export { HoldSpace, type SpaceEvent } from './hold-space.ts';

export { LiveTranscript } from './live-transcript.ts';

export { mic_level } from './level.ts';

export { talk_keys } from './store.ts';
