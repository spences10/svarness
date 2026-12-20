import { set_draft } from '@svarness/app/composer';
import type { ExtensionComposer } from '@svarness/domain/harness-api';
import type { Theme } from '@svarness/presentation';
import {
	getRenderer,
	onBlur,
	onFocus,
	onKeyRelease,
} from 'opentui-svelte';
import {
	RenderableEvents,
	type KeyEvent,
	type TextareaRenderable,
} from 'opentui-svelte/core';
import { onDestroy, onMount } from 'svelte';
import { extension_key } from '../primitives/extension-key.ts';
import type { ExtensionHost } from './extension.ts';
import { MountedExtensions, type ExtensionRuntime } from './index.ts';
import { cursor_meter } from './meter.ts';

function composer_keys(
	mounted: MountedExtensions,
	focused: () => boolean,
) {
	function key(event: KeyEvent) {
		if (!focused()) return false;

		return mounted.key(extension_key(event));
	}

	onKeyRelease((event) => {
		if (key(event)) event.preventDefault();
	});

	return key;
}

export function use_editor(
	input: () => TextareaRenderable,
	blocked: () => boolean,
	theme: () => Theme,
	onblur: () => void,
) {
	const meter = cursor_meter(getRenderer(), input, theme);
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
			meter: () => (current() ? meter.start(signal) : undefined),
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

	const blur = () => {
		meter.stop();
		onblur();
	};

	onBlur(() => {
		active = false;
		blur();
	});
	onFocus(() => (active = true));

	onMount(() => {
		const field = input();
		active = true;
		field.on(RenderableEvents.BLURRED, blur);

		return () => {
			field.off(RenderableEvents.BLURRED, blur);

			if (field.focused) blur();
			active = false;
			meter.stop();
		};
	});

	return {
		editor: { input, caret_index, insert },
		draft,
		focused,
		command(original: string) {
			const before = edits;

			return () => {
				if (edits === before && input().plainText === original)
					input().clear();
			};
		},
	};
}

export function use_composer(
	input: () => TextareaRenderable,
	blocked: () => boolean,
	viewing_child: () => boolean,
	slots: ExtensionRuntime,
	host: ExtensionHost & { theme: () => Theme },
) {
	const editor = use_editor(input, blocked, host.theme, () =>
		mounted.blur(),
	);

	const mounted: MountedExtensions = new MountedExtensions(slots, {
		...host,
		draft: editor.draft,
		main: () => editor.focused() && !viewing_child(),
	});

	onDestroy(() => mounted.dispose());

	return {
		...editor,
		mounted,
		key: composer_keys(mounted, editor.focused),
	};
}
