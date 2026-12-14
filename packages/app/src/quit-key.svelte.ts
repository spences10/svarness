import { quit_again_text } from '@svarness/presentation';

// Ctrl+C quits on the second press. The first shows how for `wait`
// milliseconds, and a press while it shows is the second.
export class QuitKey {
	// What the first press says, while a second one would quit.
	hint = $state('');
	#wait: number;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(wait = 2000) {
		this.#wait = wait;
	}

	// True when this press is the second in time: quit now.
	press() {
		clearTimeout(this.#timer);

		if (this.hint) return true;
		this.hint = quit_again_text;
		this.#timer = setTimeout(() => (this.hint = ''), this.#wait);
		this.#timer.unref?.();

		return false;
	}

	dispose() {
		clearTimeout(this.#timer);
	}
}
