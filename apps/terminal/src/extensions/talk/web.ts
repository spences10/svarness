import {
	open_talk_socket,
	type Talk,
	type TalkWebState,
} from '@svarness/talk';
import type { WebExtension } from '@svarness/web';

// What the page shows before a hold of Space starts dictation.
export function talk_web_state(talk: Talk | undefined): TalkWebState {
	if (!talk)
		return {
			ready: false,
			note: 'Talk is unavailable in the offline demo.',
		};

	if (talk.error) return { ready: false, note: talk.error };
	const s = talk.status();

	if (s.ready)
		return {
			ready: true,
			note: `Hold Space to dictate · audio goes to ${s.destination}${s.local ? ', on this machine' : ''}`,
		};

	return {
		ready: false,
		note:
			!s.key_source && s.provider.key === 'required'
				? 'Talk is not set up. Run /talk setup in the terminal.'
				: 'Talk is off. Run /talk on in the terminal.',
	};
}

// Talk in the browser twin: the page records and streams audio here, and
// this process opens the speech session with the stored key.
export const talk_web = (talk: Talk | undefined): WebExtension => ({
	id: 'talk',
	state: () => talk_web_state(talk),
	socket: (peer) =>
		open_talk_socket(
			(on) => {
				if (!talk)
					throw new Error('Talk is unavailable in the offline demo.');

				return talk.listen(on);
			},
			{
				send: (event) => peer.send(JSON.stringify(event)),
				close: () => peer.close(),
			},
		),
});
