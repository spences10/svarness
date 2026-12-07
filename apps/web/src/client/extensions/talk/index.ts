import type { ClientExtension } from '../extension';
import { Dictation } from './dictation.svelte';

// Talk in the page: hold Space or press Dictate. Its server half is the
// terminal's talk extension (apps/terminal/src/extensions/talk/web.ts).
export const talk: ClientExtension = {
	id: 'talk',
	mount(host) {
		const dictation = new Dictation(host);

		return {
			start: () => void dictation.refresh(),
			key: (event) => dictation.key(event),
			title: () => dictation.title,
			button: () =>
				dictation.web && {
					label: dictation.state ? 'Stop' : 'Dictate',
					title: dictation.web.note,
					press: () => dictation.toggle(),
				},
			dispose: () => dictation.cancel(),
		};
	},
};
