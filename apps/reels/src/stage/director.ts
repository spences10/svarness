/**
 * What a scene's script can do: type into the real composer, and
 * answer as the terminal would, by pushing the conversation to the
 * page. With reduced motion every wait is skipped.
 */
import type { ThemeData } from '@svarness/view';
import { push, type PageAction } from './fake-server';
import { pace, stream_steps } from './pace';
import type { Director, ReelMessage, ReelSnapshot } from './types';

const pause = (ms: number) =>
	new Promise<void>((done) => setTimeout(done, ms));

/** A pause in the script, skipped when the reel holds still. */
const sleep = (ms: number, still: boolean) =>
	still ? Promise.resolve() : pause(ms);

const empty_state = (theme: ThemeData): ReelSnapshot => ({
	messages: [],
	phase: 'idle',
	activity: null,
	error: null,
	mode: 'auto',
	pending: null,
	pending_command: null,
	widgets: [],
	theme,
	check: '',
	queue: [],
	round_limit: null,
});

/** Waits until the page has drawn `selector`. */
async function drawn<T extends Element>(selector: string) {
	for (;;) {
		const found = document.querySelector<T>(selector);

		if (found) return found;
		await pause(50);
	}
}

/** Sets the composer's text the way typing does, so Svelte hears it. */
function type_value(field: HTMLTextAreaElement, value: string) {
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
}

export function create_director(theme: ThemeData, still: boolean) {
	let state = empty_state(theme);
	let sent: ((text: string) => void) | undefined;

	const show = (next: Partial<ReelSnapshot>) => {
		state = { ...state, ...next };
		push(state);
	};

	const add = (message: ReelMessage) =>
		show({ messages: [...state.messages, message] });

	/** The page sent a message: the terminal would add it and reply. */
	function on_action(action: PageAction) {
		if (action.action !== 'send' || !action.text) return;
		add({ role: 'user', text: action.text });
		show({ phase: 'replying' });
		sent?.(action.text);
	}

	const director: Director = {
		async ask(text) {
			const field = await drawn<HTMLTextAreaElement>('textarea');
			const delivered = new Promise<string>((done) => (sent = done));

			for (
				let end = still ? text.length : 1;
				end <= text.length;
				end++
			) {
				type_value(field, text.slice(0, end));
				await sleep(pace.key_ms, still);
			}

			field.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
			);
			await delivered;
		},

		async reply(text) {
			const at = state.messages.length;

			for (const step of stream_steps(text, pace.words_per_step)) {
				const messages = state.messages.slice(0, at);

				show({
					messages: [...messages, { role: 'assistant', text: step }],
				});
				await sleep(pace.step_ms, still);
			}

			show({ phase: 'idle' });
		},

		wait: (ms) => sleep(ms, still),

		clear() {
			state = empty_state(theme);
			push(state);
		},
	};

	return { director, on_action, start: () => push(state) };
}
