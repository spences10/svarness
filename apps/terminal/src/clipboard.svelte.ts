import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import { getRenderer } from 'opentui-svelte';
import {
	createClipboard,
	createHostClipboard,
	createRendererClipboardAdapter,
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

	const clipboard = createClipboard({
		host: createHostClipboard(),
		terminal: createRendererClipboardAdapter(renderer),
	});

	let notice = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let disposed = false;

	function report(message: string) {
		if (disposed) return;
		notice = message;
		clearTimeout(timer);
		timer = setTimeout(() => (notice = ''), 2000);
	}

	const copy = (selection: { getSelectedText(): string } | null) =>
		copy_text(selection?.getSelectedText() ?? '');

	async function copy_text(text: string): Promise<boolean> {
		if (!text.trim()) return false;

		const result = await clipboard
			.writeText(text, { destination: 'best-available' })
			.catch(() => undefined);

		const copied =
			result?.host.status === 'written' ||
			result?.terminal.status === 'attempted';

		if (copied) report(`Copied ${text.length} characters`);
		else report('Could not copy to clipboard');

		return copied;
	}

	async function paste(event: MouseEvent) {
		if (event.button !== MouseButton.RIGHT) return;

		const { input, panel, shown } = target();
		const focused = renderer.currentFocusedRenderable;
		const session = services()?.current_session();

		const result = await clipboard
			.read({ preferredTypes: ['text/plain'] })
			.catch(() => undefined);

		if (
			disposed ||
			focused !== renderer.currentFocusedRenderable ||
			panel !== target().panel ||
			shown !== target().shown ||
			session !== services()?.current_session()
		)
			return;

		if (result?.status === 'empty') return;

		if (result?.status !== 'read')
			return report('Cannot read clipboard text');

		const { bytes } = result.representation;

		if (!bytes.length) return;

		if (!panel) input.focus();
		renderer.keyInput.processPaste(bytes);
	}

	renderer.on('selection', copy);
	onDestroy(() => {
		disposed = true;
		renderer.off('selection', copy);
		void clipboard.dispose();
		clearTimeout(timer);
	});

	return {
		paste,
		copy_text,
		get notice() {
			return notice;
		},
	};
}
