import { set_draft } from '@svarness/app/composer';
import type { ExtensionComposer } from '@svarness/domain/extension-api';
import { onBlur, onFocus, onKeyRelease } from 'opentui-svelte';
import {
	RenderableEvents,
	type KeyEvent,
	type TextareaRenderable,
} from 'opentui-svelte/core';
import { onDestroy, onMount } from 'svelte';
import type { ExtensionHost } from './extension.ts';
import { MountedExtensions, type ExtensionSlot } from './index.ts';

// Track presses even if no handler claimed them. A hold can be recognised
// on a repeat, but a key pressed in another field never belongs here.
function composer_keys(
	mounted: MountedExtensions,
	focused: () => boolean,
) {
	const down = new Set<string>();

	function blur() {
		down.clear();
		mounted.blur();
	}

	function key(event: KeyEvent) {
		if (!focused()) return false;
		const { name, ctrl, meta, shift } = event;
		let kind = event.eventType;

		if (kind === 'press' && event.repeated) kind = 'repeat';

		if (kind === 'press') down.add(name);
		else if (!down.has(name)) return false;
		else if (kind === 'release') down.delete(name);

		return mounted.key({ name, ctrl, meta, shift, kind });
	}

	onKeyRelease((event) => {
		if (key(event)) event.preventDefault();
	});

	return { key, blur };
}

// Only the main input has the draft. Never follow the renderer's current
// focus into a panel. Recheck even for a retained adapter.
export function use_composer(
	input: () => TextareaRenderable,
	blocked: () => boolean,
	viewing_agent: () => boolean,
	slots: readonly ExtensionSlot[],
	host: Omit<ExtensionHost, 'composer' | 'draft' | 'main'>,
) {
	let active = false;
	let edits = 0;

	const focused = () =>
		active && !blocked() && !input().isDestroyed && input().focused;

	const caret_index = () =>
		input().editBuffer.cellOffsetToStringIndex(input().cursorOffset);

	const insert = (text: string) => input().insertText(text);

	function draft(
		signal?: AbortSignal,
	): ExtensionComposer | undefined {
		const current = () => !signal?.aborted && focused();

		if (!current()) return;

		return {
			text: () => (current() ? input().plainText : ''),
			caret: () => (current() ? caret_index() : 0),
			set(text, caret) {
				if (!current()) return;
				edits++;
				set_draft(input(), text, caret);
			},
			insert(text) {
				if (!current()) return;
				edits++;
				insert(text);
			},
		};
	}

	const mounted = new MountedExtensions(slots, {
		...host,
		composer: input,
		draft,
		main: () => focused() && !viewing_agent(),
	});

	const { key, blur } = composer_keys(mounted, focused);

	onBlur(() => {
		active = false;
		blur();
	});
	onFocus(() => (active = true));

	onMount(() => {
		const field = input();
		active = true;
		field.on(RenderableEvents.BLURRED, blur);

		return () => field.off(RenderableEvents.BLURRED, blur);
	});

	onDestroy(() => {
		active = false;
		mounted.dispose();
	});

	return {
		editor: { input, caret_index, insert },
		mounted,
		key,
		// A command can intentionally put its own text back for editing.
		command(original: string) {
			const before = edits;

			return () => {
				if (edits === before && input().plainText === original)
					input().clear();
			};
		},
	};
}
