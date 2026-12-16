import { quit_again_text } from '@svarness/presentation';

export class QuitKey {
	hint = $state('');
	#wait: number;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(wait = 2000) {
		this.#wait = wait;
	}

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
