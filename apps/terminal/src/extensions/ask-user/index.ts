import type { Questions } from '@svarness/ask-user';
import { createSubscriber } from 'svelte/reactivity';
import { extension_panel, type ExtensionHost } from '../extension.ts';
import AskPanel from './panel.svelte';

const waiting_title = 'Question waiting · close this to answer';

// Trust and extension prompts need this panel even when ask_user is off.
export function mount_questions(
	host: ExtensionHost,
	questions: Questions,
) {
	let shown: ReturnType<ExtensionHost['open_panel']> | undefined;

	// Answering or stopping the turn closes the question panel.
	const show = () => {
		shown?.close();
		const ask = questions.pending;

		shown = ask
			? host.open_panel(extension_panel(AskPanel, { questions, ask }))
			: undefined;
	};

	const dispose = questions.listen(show);

	// One asked while the session started is already waiting.
	show();

	const changes = createSubscriber((update) =>
		questions.listen(update),
	);

	return {
		title: () => {
			changes();

			return shown?.waiting() ? waiting_title : '';
		},
		waiting: () => {
			changes();

			return !!questions.pending;
		},
		dispose,
	};
}
