import { open_ask_socket, type Questions } from '@svarness/ask-user';
import type { WebExtension } from '@svarness/web';

// ask_user in the browser twin: the page shows the waiting question and
// answers it over a socket; the terminal's panel answers the same one.
export const ask_user_web = (
	questions: Questions | undefined,
): WebExtension => ({
	id: 'ask-user',
	// Whether the page has anything to connect to: not in the offline demo.
	state: () => ({ available: !!questions }),
	socket: (peer) => {
		if (!questions)
			throw new Error('ask_user is unavailable offline.');

		return open_ask_socket(questions, {
			send: (event) => peer.send(JSON.stringify(event)),
		});
	},
});
