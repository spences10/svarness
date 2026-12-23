import { scroll_options } from '@svarness/app/scroll-bar';
import type { Theme } from '@svarness/presentation';
import {
	notice_box_id,
	plain_notice,
	type NoticeContent,
} from '@svarness/presentation';
import { get_primitives } from '@svarness/ui';
import {
	MouseButton,
	type ScrollBoxRenderable,
} from 'opentui-svelte/core';
import { tick, untrack } from 'svelte';
import { smooth_wheel } from './primitives/smooth-wheel.ts';
import type { PromptNavigator } from './transcript/navigator.svelte.ts';

export class ScrollWatch {
	behind = $state(false);
	#box: ScrollBoxRenderable | undefined;
	#primitives = get_primitives();

	attach(
		box: ScrollBoxRenderable,
		theme: Theme,
		mode: string,
		navigator?: PromptNavigator,
	) {
		if (this.#box !== box) {
			this.#box = box;
			smooth_wheel(box, () => this.#primitives.reduced_motion());
		}

		const bar = box.verticalScrollBar;

		box.scrollbarOptions = scroll_options(theme, theme.background);
		bar.visible = mode === 'on' ? undefined : false;

		const update = () => {
			this.behind =
				bar.scrollSize - bar.viewportSize - bar.scrollPosition > 1;
			navigator?.update(box);
		};

		box.onMouseDown = ({ button, target }) => {
			if (button !== MouseButton.LEFT || !target || target === box)
				return;

			if (
				target.screenY + target.height <
				box.viewport.screenY + box.viewport.height
			)
				box.afterLayout(box.anchor(target));
		};

		bar.onChange = update;
		box.content.onSizeChange = update;
		box.viewport.onSizeChange = update;
		untrack(update);

		return () => navigator?.detach();
	}

	async show_notice(content: NoticeContent) {
		const box = this.#box;

		if (!box) return;

		if (plain_notice(content)) return this.bottom();

		await tick();

		if (box.isDestroyed) return;
		box.scrollAcceleration.reset();
		box.scrollChildIntoView(notice_box_id, { align: 'start' });
	}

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
