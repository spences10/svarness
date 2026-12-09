// Dictation from the browser twin. The page records and sends audio over a
// socket; the terminal holds the keys and opens the speech session, so a
// key never reaches the page. No Node or DOM imports: both sides use this.
import * as v from 'valibot';
import type { SpeechHandlers, SpeechSession } from './provider.ts';

export { sample_rate } from './provider.ts';

// What the page shows before it records: whether a hold of Space starts
// dictation, and a line saying where audio goes or how to turn talk on.
const state_schema = v.object({
	ready: v.boolean(),
	note: v.string(),
});

export type TalkWebState = v.InferOutput<typeof state_schema>;

// GET /ext/talk/state's body, or undefined when it is not a state.
export function parse_talk_state(
	body: string,
): TalkWebState | undefined {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), state_schema),
		body,
	);

	return parsed.success ? parsed.output : undefined;
}

// Terminal to page, as JSON text frames. error: the session stopped and
// nothing more will arrive. done: the last transcript after finish arrived.
const event_schema = v.variant('kind', [
	v.object({
		kind: v.literal('transcript'),
		text: v.string(),
		final: v.boolean(),
	}),
	v.object({ kind: v.literal('error'), message: v.string() }),
	v.object({ kind: v.literal('done') }),
]);

export type TalkSocketEvent = v.InferOutput<typeof event_schema>;

const frame_schema = v.pipe(v.string(), v.parseJson(), event_schema);

// Page to terminal: binary frames of mono s16 PCM at sample_rate, then
// one of these as text.
export type TalkSocketCommand = 'finish' | 'cancel';

// The terminal's side of one socket: audio in, transcripts out. `listen`
// opens the speech session (Talk.listen), and may throw when talk is off.
export function open_talk_socket(
	listen: (on: SpeechHandlers) => SpeechSession,
	peer: { send(event: TalkSocketEvent): void; close(): void },
) {
	let ended = false;

	const end = (event?: TalkSocketEvent) => {
		if (ended) return;
		ended = true;

		if (event) peer.send(event);
		peer.close();
	};

	let session: SpeechSession | undefined;

	async function finish(open: SpeechSession) {
		try {
			await open.finish();
			end({ kind: 'done' });
		} catch (error) {
			end({
				kind: 'error',
				message:
					error instanceof Error ? error.message : String(error),
			});
		}
	}

	try {
		session = listen({
			transcript: ({ text, final }) =>
				!ended && peer.send({ kind: 'transcript', text, final }),
			error: (message) => end({ kind: 'error', message }),
		});
	} catch (error) {
		end({
			kind: 'error',
			message: error instanceof Error ? error.message : String(error),
		});
	}

	return {
		message(data: string | Uint8Array<ArrayBuffer>) {
			if (ended || !session) return;

			if (data instanceof Uint8Array) return session.send(data);

			if (data === 'cancel') {
				session.cancel();

				return end();
			}

			if (data === 'finish') void finish(session);
		},
		// The page went away: drop whatever was recording.
		close() {
			if (!ended) session?.cancel();
			ended = true;
		},
	};
}

// A frame from the terminal, or undefined when it is not one.
export function parse_talk_event(
	data: string,
): TalkSocketEvent | undefined {
	const parsed = v.safeParse(frame_schema, data);

	return parsed.success ? parsed.output : undefined;
}
