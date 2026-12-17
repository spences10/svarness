import type { Questions } from '@svarness/app/questions';
import { createSubscriber } from 'svelte/reactivity';
import {
	extension_panel,
	type ExtensionHost,
} from '../extensions/extension.ts';
import AskPanel from './panel.svelte';

const waiting_title = 'Question waiting · close this to answer';

export function mount_questions(
	host: ExtensionHost,
	questions: Questions,
) {
	let shown: ReturnType<ExtensionHost['open_panel']> | undefined;

	const show = () => {
		shown?.close();
		const ask = questions.pending;

		shown = ask
			? host.open_panel(extension_panel(AskPanel, { questions, ask }))
			: undefined;
	};

	const dispose = questions.listen(show);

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
