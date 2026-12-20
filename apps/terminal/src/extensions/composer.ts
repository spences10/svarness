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

export function use_composer(
	input: () => TextareaRenderable,
	blocked: () => boolean,
	viewing_child: () => boolean,
	slots: ExtensionRuntime,
	host: ExtensionHost & { theme: () => Theme },
) {
	const meter = cursor_meter(getRenderer(), input, host.theme);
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

	const mounted = new MountedExtensions(slots, {
		...host,
		draft,
		main: () => focused() && !viewing_child(),
	});

	const key = composer_keys(mounted, focused);

	const blur = () => {
		meter.stop();
		mounted.blur();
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

		return () => field.off(RenderableEvents.BLURRED, blur);
	});

	onDestroy(() => {
		active = false;
		meter.stop();
		mounted.dispose();
	});

	return {
		editor: { input, caret_index, insert },
		mounted,
		key,
		command(original: string) {
			const before = edits;

			return () => {
				if (edits === before && input().plainText === original)
					input().clear();
			};
		},
	};
}
