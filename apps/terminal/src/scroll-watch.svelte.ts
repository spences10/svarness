import { scroll_options } from '@svarness/app/scroll-bar';
import { get_primitives } from '@svarness/ui';
import type { Theme } from '@svarness/presentation';
import {
	notice_box_id,
	type NoticeContent,
} from '@svarness/presentation';
import {
	MouseButton,
	type ScrollBoxRenderable,
} from 'opentui-svelte/core';
import { tick } from 'svelte';
import { smooth_wheel } from './primitives/smooth-wheel.ts';

// Tells whether the log is scrolled away from its end, so the app can offer a
// jump, and keeps its scroll bar in the theme.
export class ScrollWatch {
	behind = $state(false);
	#box: ScrollBoxRenderable | undefined;
	#primitives = get_primitives();

	attach(box: ScrollBoxRenderable, theme: Theme) {
		if (this.#box !== box) {
			this.#box = box;
			smooth_wheel(box, () => this.#primitives.reduced_motion());
		}

		const bar = box.verticalScrollBar;

		box.scrollbarOptions = scroll_options(theme, theme.background);

		const update = () => {
			this.behind =
				bar.scrollSize - bar.viewportSize - bar.scrollPosition > 1;
		};

		// Keep the clicked row under the pointer through the fold's layout.
		box.onMouseDown = ({ button, target }) => {
			if (button !== MouseButton.LEFT || !target || target === box)
				return;

			// At the last row follow instead, or the details open off screen.
			if (
				target.screenY + target.height <
				box.viewport.screenY + box.viewport.height
			)
				box.afterLayout(box.anchor(target));
		};

		bar.onChange = update;
		box.content.onSizeChange = update;
		update();
	}

	async show_notice(content: NoticeContent) {
		const box = this.#box;

		if (!box) return;

		if (!Array.isArray(content)) return this.bottom();

		// The report is not in the transcript until Svelte mounts it.
		await tick();

		if (box.isDestroyed) return;
		box.scrollAcceleration.reset();
		box.scrollChildIntoView(notice_box_id, { align: 'start' });
	}

	// Scrolling to the end also resumes following new output.
	bottom() {
		this.#box?.scrollAcceleration.reset();
		this.#box?.scrollTo(Infinity);
	}

	top() {
		this.#box?.scrollAcceleration.reset();
		this.#box?.scrollTo(0);
	}

	key(key: { ctrl: boolean; name: string }) {
		if (key.name === 'pageup' || key.name === 'pagedown') {
			this.#box?.scrollAcceleration.reset();
			this.#box?.scrollBy(key.name === 'pageup' ? -1 : 1, 'viewport');
		} else if (key.ctrl && key.name === 'end') this.bottom();
		else if (key.ctrl && key.name === 'home') this.top();
		else return false;

		return true;
	}
}
