import type { ScrollBoxRenderable } from 'opentui-svelte/core';

// Tells whether the log is scrolled away from its end, so the app can offer a jump.
export class ScrollWatch {
	behind = $state(false);
	#box: ScrollBoxRenderable | undefined;

	attach(box: ScrollBoxRenderable) {
		this.#box = box;
		const bar = box.verticalScrollBar;

		const update = () => {
			this.behind =
				bar.scrollSize - bar.viewportSize - bar.scrollPosition > 1;
		};

		bar.onChange = update;
		box.content.onSizeChange = update;
		update();
	}

	// Scrolling to the end also resumes following new output.
	bottom() {
		this.#box?.scrollTo(Infinity);
	}

	top() {
		this.#box?.scrollTo(0);
	}

	// Ctrl+End jumps to the end and follows; Ctrl+Home goes to the top. True when it acted.
	key(key: { ctrl: boolean; name: string }) {
		if (!key.ctrl || (key.name !== 'end' && key.name !== 'home'))
			return false;

		if (key.name === 'end') this.bottom();
		else this.top();

		return true;
	}
}
