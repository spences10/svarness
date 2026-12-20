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

	async function copy(
		selection: { getSelectedText(): string } | null,
	) {
		const text = selection?.getSelectedText() ?? '';

		if (!text.trim()) return;

		const result = await clipboard
			.writeText(text, { destination: 'best-available' })
			.catch(() => undefined);

		if (
			result?.host.status === 'written' ||
			result?.terminal.status === 'attempted'
		)
			report(`Copied ${text.length} characters`);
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
		get notice() {
			return notice;
		},
	};
}
