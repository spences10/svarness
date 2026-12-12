import type { ClientExtension } from '../extension.ts';
import { BrowserDictation } from './dictation.svelte.ts';

// Talk in the page: hold Space, as in the terminal. Its server half is the
// terminal's talk extension (apps/terminal/src/extensions/talk/web.ts).
export const talk: ClientExtension = {
	id: 'talk',
	mount(host) {
		const dictation = new BrowserDictation(host);

		return {
			start: () => void dictation.refresh(),
			key: (event) => dictation.key(event),
			title: () => dictation.title,
			hint: () =>
				dictation.web?.ready ? 'hold Space to dictate' : '',
			dispose: () => dictation.cancel(),
		};
	},
};
