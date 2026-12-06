import type { getRenderer } from 'opentui-svelte';

type Renderer = ReturnType<typeof getRenderer>;

// Selecting text with the mouse copies it, like a normal terminal: by
// OSC 52 where the terminal supports it, and through the system clipboard.
export class SelectionCopy {
	// "Copied N characters" for two seconds after a copy.
	copied = $state('');
	#renderer: Renderer;
	#copy_text: (text: string) => Promise<boolean>;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		renderer: Renderer,
		copy_text: (text: string) => Promise<boolean>,
	) {
		this.#renderer = renderer;
		this.#copy_text = copy_text;
		renderer.on('selection', this.#on_selection);
	}

	#on_selection = (
		selection: { getSelectedText(): string } | null,
	) => {
		const text = selection?.getSelectedText() ?? '';

		if (!text.trim()) return;

		const osc52 =
			this.#renderer.capabilities?.osc52_support !== 'unsupported';

		if (osc52) this.#renderer.copyToClipboardOSC52(text);
		void this.#copy_text(text).then((ok) => {
			if (!ok && !osc52) return;
			this.copied = `Copied ${text.length} characters`;
			clearTimeout(this.#timer);
			this.#timer = setTimeout(() => (this.copied = ''), 2000);
		});
	};

	dispose() {
		this.#renderer.off('selection', this.#on_selection);
		clearTimeout(this.#timer);
	}
}
