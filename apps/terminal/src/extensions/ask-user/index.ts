import { ask_user_tool, Questions } from '@svarness/ask-user';
import { createSubscriber } from 'svelte/reactivity';
import {
	extension_panel,
	type Extension,
	type ExtensionHost,
} from '../extension';
import AskPanel from './panel.svelte';
import { ask_user_web } from './web';

const waiting_title = 'Question waiting · close this to answer';

// The ask_user tool: the model offers a short list to choose from, answered
// in a terminal panel or in the browser twin, whichever answers first.
export const ask_user: Extension<Questions> = {
	id: 'ask-user',
	commands: [],
	start: () => new Questions(),
	tools: (questions) => (questions ? [ask_user_tool(questions)] : []),
	mount(host, questions) {
		let shown: ReturnType<ExtensionHost['open_panel']> | undefined;

		// A question opens the panel; an answer from either screen closes it.
		const stop = questions?.listen(() => {
			shown?.close();
			const ask = questions.pending;

			shown = ask
				? host.open_panel(
						extension_panel(AskPanel, { questions, ask }),
					)
				: undefined;
		});

		const changes = createSubscriber((update) =>
			questions?.listen(update),
		);

		return {
			title: () => (shown?.waiting() ? waiting_title : ''),
			waiting: () => {
				changes();

				return !!questions?.pending;
			},
			dispose: () => stop?.(),
		};
	},
	web: { part: ask_user_web },
};
