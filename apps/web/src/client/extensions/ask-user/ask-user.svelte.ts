import { answer_fits, type Ask } from '@svarness/ask-user';
import {
	parse_ask_event,
	type AskSocketCommand,
} from '@svarness/ask-user/socket';

// How long after the socket drops before the page connects again.
const retry_ms = 2000;

// The question the model is waiting on, from the terminal. The page
// shows it as a form and sends the answer back; the terminal's panel
// answers the same question, and whichever comes first clears the other.
export class AskUser {
	// The waiting question; undefined when there is none.
	ask = $state.raw<Ask>();

	#socket?: WebSocket;
	#timer?: ReturnType<typeof setTimeout>;
	#stopped = false;

	async start() {
		try {
			const response = await fetch('/ext/ask-user/state');

			if (!response.ok || !(await response.json()).available) return;
		} catch {
			return;
		}

		if (!this.#stopped) this.#connect();
	}

	#connect() {
		const socket = (this.#socket = new WebSocket(
			`ws://${location.host}/ext/ask-user/socket`,
		));

		socket.onmessage = (message) => {
			const event = parse_ask_event(String(message.data));

			if (event)
				this.ask = event.kind === 'ask' ? event.ask : undefined;
		};

		socket.onclose = () => {
			if (this.#socket !== socket) return;
			this.#socket = undefined;
			this.ask = undefined;

			if (!this.#stopped)
				this.#timer = setTimeout(() => this.#connect(), retry_ms);
		};
	}

	#send(command: AskSocketCommand) {
		if (this.#socket?.readyState === WebSocket.OPEN)
			this.#socket.send(JSON.stringify(command));
		// The socket's idle event closes the form once the terminal accepts it.
	}

	answer(picked: readonly string[], text: string) {
		const ask = this.ask;
		const words = text.trim() || undefined;

		if (
			!ask ||
			!answer_fits(ask, { kind: 'answered', picked, text: words })
		)
			return;

		this.#send({
			kind: 'answer',
			id: ask.id,
			picked: [...picked],
			text: words,
		});
	}

	dismiss() {
		if (this.ask) this.#send({ kind: 'dismiss', id: this.ask.id });
	}

	dispose() {
		this.#stopped = true;
		clearTimeout(this.#timer);
		this.#socket?.close();
		this.#socket = undefined;
	}
}
