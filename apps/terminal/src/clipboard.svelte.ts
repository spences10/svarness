import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import { getRenderer } from 'opentui-svelte';
import {
	MouseButton,
	type MouseEvent,
	type TextareaRenderable,
} from 'opentui-svelte/core';
import { onDestroy } from 'svelte';
import type { AppPanel } from './app-props.ts';

export function use_clipboard(
	services: () => AppServices | undefined,
	target: () => {
		panel: AppPanel | boolean;
		shown: Conversation;
		input: TextareaRenderable;
	},
) {
	const renderer = getRenderer();
	let notice = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let disposed = false;

	function report(message: string) {
		if (disposed) return;
		notice = message;
		clearTimeout(timer);
		timer = setTimeout(() => (notice = ''), 2000);
	}

	// Copy selections both through the terminal and on the desktop.
	async function copy(
		selection: { getSelectedText(): string } | null,
	) {
		const text = selection?.getSelectedText() ?? '';

		if (!text.trim()) return;

		const osc52 =
			renderer.capabilities?.osc52_support !== 'unsupported';

		if (osc52) renderer.copyToClipboardOSC52(text);

		if ((await services()?.copy_text(text)) || osc52)
			report(`Copied ${text.length} characters`);
	}

	async function paste(event: MouseEvent) {
		if (event.button !== MouseButton.RIGHT) return;

		const { input, panel, shown } = target();
		const focused = renderer.currentFocusedRenderable;
		const session = services()?.current_session();
		const text = await services()?.read_clipboard();

		// Never deliver a late read to a different field or conversation.
		if (
			disposed ||
			focused !== renderer.currentFocusedRenderable ||
			panel !== target().panel ||
			shown !== target().shown ||
			session !== services()?.current_session()
		)
			return;

		if (text === undefined)
			return report('Cannot read clipboard text');

		if (!text) return;

		// Selecting in the transcript can leave the scrollbox focused.
		if (!panel) input.focus();
		// Use the same path as bracketed paste, including masked inputs.
		renderer.keyInput.processPaste(new TextEncoder().encode(text));
	}

	renderer.on('selection', copy);
	onDestroy(() => {
		disposed = true;
		renderer.off('selection', copy);
		clearTimeout(timer);
	});

	return {
		paste,
		get notice() {
			return notice;
		},
	};
}
