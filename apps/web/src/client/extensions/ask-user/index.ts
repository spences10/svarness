import { client_form, type ClientExtension } from '../extension.ts';
import { AskUser } from './ask-user.svelte.ts';
import AskForm from './form.svelte';

// ask_user in the page: the model's question as a form above the composer.
// Its server half is the terminal's ask-user extension
// (apps/terminal/src/extensions/ask-user/web.ts).
export const ask_user: ClientExtension = {
	id: 'ask-user',
	mount() {
		const asking = new AskUser();

		return {
			start: () => void asking.start(),
			waiting: () => !!asking.ask,
			form: () =>
				asking.ask &&
				// A new question is a new form, not the last one's state.
				client_form(AskForm, asking.ask.id, {
					ask: asking.ask,
					answer: (picked: readonly string[], text: string) =>
						asking.answer(picked, text),
					dismiss: () => asking.dismiss(),
				}),
			dispose: () => asking.dispose(),
		};
	},
};
