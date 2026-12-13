/**
 * The conversation a reel plays, held as the snapshot the page reads.
 * Every change is pushed to the page at once.
 */
import type { ThemeData } from '@svarness/view';
import { push } from './fake-server.ts';
import type { ReelMessage, ReelSnapshot } from './types.ts';

const empty = (theme: ThemeData): ReelSnapshot => ({
	messages: [],
	phase: 'idle',
	activity_display: 'compact',
	reduce_motion: 'off',
	run_started_at: null,
	error: null,
	widgets: [],
	theme,
	check: '',
	queue: [],
	suggestion: '',
	enter_queues: false,
	session_name: '',
	tab_title: null,
	splash: null,
	meter: null,
	model: '',
	agents: [],
	viewing: null,
	commands: [],
});

export function create_conversation(theme: ThemeData) {
	let state = empty(theme);

	const show = (next: Partial<ReelSnapshot>) => {
		state = { ...state, ...next };
		push(state);
	};

	let next_key = 0;

	const add = (message: Omit<ReelMessage, 'key'>) =>
		show({
			messages: [...state.messages, { ...message, key: next_key++ }],
		});

	/** The reply being written, made if the last message is the user's. */
	const reply_index = () => {
		const last = state.messages.at(-1);

		if (last?.role === 'assistant') return state.messages.length - 1;

		add({ role: 'assistant', text: '' });

		return state.messages.length - 1;
	};

	/** Changes the reply being written. */
	const edit_reply = (edit: (reply: ReelMessage) => ReelMessage) => {
		const at = reply_index();
		const messages = [...state.messages];

		messages[at] = edit(messages[at]!);
		show({ messages });
	};

	return {
		get state() {
			return state;
		},
		show,
		edit_reply,
		add,
		reset() {
			state = empty(theme);
			push(state);
		},
	};
}

export type Conversation = ReturnType<typeof create_conversation>;
