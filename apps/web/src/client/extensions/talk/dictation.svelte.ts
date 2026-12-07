import {
	HoldSpace,
	type SpaceEvent,
} from '@svarness/talk/hold-space';
import { level_bars, mic_level } from '@svarness/talk/level';
import { LiveTranscript } from '@svarness/talk/live-transcript';
import {
	parse_talk_event,
	parse_talk_state,
	type TalkSocketCommand,
	type TalkWebState,
} from '@svarness/talk/socket';
import type { ComposerHost } from '../extension';
import { capture, type Capture } from './mic';

function space_kind(event: KeyboardEvent): SpaceEvent['kind'] {
	if (event.type === 'keyup') return 'release';

	return event.repeat ? 'repeat' : 'press';
}

// Voice input into the page's composer, as in the terminal: hold Space to
// record and release to stop, or the Dictate button. Audio streams to the
// terminal, which holds the key and talks to the speech provider.
export class Dictation {
	state = $state<'' | 'listening' | 'transcribing'>('');
	level = $state(0);
	// What the terminal says about talk; undefined until read, or when it
	// has no talk.
	web = $state.raw<TalkWebState>();

	#socket?: WebSocket;
	#mic?: Promise<Capture | undefined>;
	#live?: LiveTranscript;
	// Audio recorded before the socket opened.
	#waiting: Uint8Array<ArrayBuffer>[] = [];
	#finish_on_open = false;

	#hold = new HoldSpace({
		start: (typed) => this.#start(typed),
		stop: () => this.#finish(),
	});

	constructor(private readonly host: ComposerHost) {}

	async refresh() {
		try {
			const response = await fetch('/ext/talk/state');
			this.web = response.ok
				? parse_talk_state(await response.text())
				: undefined;
		} catch {
			// Keep what was read last; the next press reads again.
		}
	}

	get title() {
		if (this.state === 'transcribing') return 'Transcribing…';

		return this.state
			? `Listening ${level_bars[this.level]} · Enter stops · Esc cancels`
			: '';
	}

	// A key down or up in the composer. True when dictation used it.
	key(event: KeyboardEvent): boolean {
		const release = event.type === 'keyup';

		if (
			event.key === ' ' &&
			!event.ctrlKey &&
			!event.metaKey &&
			!event.altKey &&
			!event.isComposing
		) {
			// Read again on each press: /talk setup may have run since.
			if (!release && !event.repeat) void this.refresh();

			if (!this.web) return false;

			return this.#hold.space({
				kind: space_kind(event),
				at: Date.now(),
			});
		}

		if (release) return false;

		if (!this.#hold.recording) {
			this.#hold.other();

			return false;
		}

		if (event.key === 'Escape') this.cancel();
		else if (event.key === 'Enter') this.toggle();
		else return false;

		return true;
	}

	// The button: start, or finish what is recording. Says why when talk
	// is not ready.
	toggle() {
		if (this.#socket) {
			this.#hold.reset();
			this.#finish();
		} else if (this.#start(0)) this.#hold.started();
		else if (this.web) this.host.report(this.web.note);
	}

	cancel() {
		this.#hold.reset();
		this.#command('cancel');
		this.#end();
	}

	// `typed`: spaces the hold put before the caret before it was recognised.
	#start(typed: number): boolean {
		if (!this.web?.ready || this.#socket) return false;
		this.#untype(typed);
		this.#live = new LiveTranscript(this.host);

		const socket = (this.#socket = new WebSocket(
			`ws://${location.host}/ext/talk/socket`,
		));

		socket.onopen = () => {
			for (const pcm of this.#waiting) socket.send(pcm);
			this.#waiting = [];

			if (this.#finish_on_open) socket.send('finish');
		};

		socket.onmessage = (message) => this.#event(String(message.data));
		socket.onclose = () => {
			if (this.#socket === socket) this.#end();
		};

		this.#mic = this.#open_mic(socket);

		this.state = 'listening';

		return true;
	}

	// Asks for the microphone; says why and stops when it is refused.
	async #open_mic(socket: WebSocket): Promise<Capture | undefined> {
		try {
			return await capture((pcm) => {
				this.level = mic_level(pcm);

				if (socket.readyState === WebSocket.OPEN) socket.send(pcm);
				else this.#waiting.push(pcm);
			});
		} catch (error) {
			this.host.report(
				'Talk · microphone: ' +
					(error instanceof Error ? error.message : String(error)),
			);
			this.cancel();

			return undefined;
		}
	}

	#event(data: string) {
		const event = parse_talk_event(data);

		if (event?.kind === 'transcript')
			this.#live?.update(event.text, event.final);
		else if (event?.kind === 'error') {
			this.host.report('Talk · ' + event.message);
			this.#end();
		} else if (event?.kind === 'done') this.#end();
	}

	#finish() {
		if (!this.#socket) return;
		this.#stop_mic();
		this.state = 'transcribing';
		this.#command('finish');
	}

	#command(command: TalkSocketCommand) {
		const socket = this.#socket;

		if (socket?.readyState === WebSocket.OPEN) socket.send(command);
		else if (command === 'finish') this.#finish_on_open = true;
	}

	#untype(typed: number) {
		const text = this.host.text();
		const caret = this.host.caret();
		let from = caret;

		while (from > caret - typed && text[from - 1] === ' ') from--;

		if (from < caret)
			this.host.set(text.slice(0, from) + text.slice(caret), from);
	}

	#stop_mic() {
		void this.#mic?.then((mic) => mic?.stop());
		this.#mic = undefined;
		this.level = 0;
	}

	#end() {
		const socket = this.#socket;
		this.#socket = undefined;
		this.#stop_mic();
		socket?.close();
		this.#live?.clear();
		this.#live = undefined;
		this.#waiting = [];
		this.#finish_on_open = false;
		this.state = '';
	}
}
