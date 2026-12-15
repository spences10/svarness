import {
	ask_user_name,
	ask_user_tool,
	Questions,
} from '@svarness/ask-user';
import { createSubscriber } from 'svelte/reactivity';
import {
	extension_panel,
	type Extension,
	type ExtensionHost,
} from '../extension.ts';
import AskPanel from './panel.svelte';

const waiting_title = 'Question waiting · close this to answer';

// The shared questions and the model's own switch (F2 Extensions).
type AskState = { questions: Questions; enabled: () => boolean };

// The ask_user tool and the app's own questions (project trust) share a panel.
export const ask_user: Extension<AskState> = {
	id: 'ask-user',
	commands: [],
	start(live) {
		// Only the model tool is optional. Trust and extension prompts share the panel.
		live.extensions?.add(
			'ask-user',
			'Questions from the model',
			'Let the model ask you a question during a reply.',
		);

		return {
			questions: live.questions ?? new Questions(),
			enabled:
				live.ask_user ??
				(() => live.extensions?.active('ask-user') ?? true),
		};
	},
	// Read at the start of each turn: off, the model is not offered it.
	owns_tool: (name) => name === ask_user_name,
	tools: (state) =>
		state?.enabled() ? [ask_user_tool(state.questions)] : [],
	mount(host, state) {
		const questions = state?.questions;

		let shown: ReturnType<ExtensionHost['open_panel']> | undefined;

		// Answering or stopping the turn closes the question panel.
		const show = () => {
			shown?.close();
			const ask = questions?.pending;

			shown =
				questions && ask
					? host.open_panel(
							extension_panel(AskPanel, { questions, ask }),
						)
					: undefined;
		};

		const stop = questions?.listen(show);

		// One asked while the session started is already waiting.
		show();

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
};
