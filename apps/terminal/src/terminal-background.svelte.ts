import type { Settings } from '@svarness/app/settings/settings.svelte';
import type {
	CliRenderer,
	TerminalColors,
} from 'opentui-svelte/core';

// The emulator paints the padding outside OpenTUI's grid. Only change
// its colour if we can restore the shell's actual background, which
// can differ from the emulator's configured default (OSC 111).
export function sync_terminal_background(
	renderer: CliRenderer,
	settings: Settings,
) {
	const { driver } = renderer.nativeScene;
	let closed = false;
	let stop: (() => void) | undefined;

	function set(color: string) {
		// Queue OSC 11 with the frames, not in the middle of an image.
		return (
			driver.open && driver.write(Buffer.from(`\x1b]11;${color}\x07`))
		);
	}

	function start({ defaultBackground: original }: TerminalColors) {
		if (closed || !original) return;
		let current = original;

		stop = $effect.root(() => {
			$effect(() => {
				const next = settings.active_theme.background;

				if (next !== current && set(next)) current = next;
			});

			return () => {
				if (current !== original) set(original);
			};
		});
	}

	// On quit, the output queue closes before app.close(). On /reload,
	// the app closes but the renderer stays open.
	function close() {
		if (closed) return;
		closed = true;
		renderer.off('destroy', close);
		stop?.();
	}

	renderer.once('destroy', close);
	void renderer.getPalette({ size: 1 }).then(start, () => {
		// Closing the terminal cancels a pending palette query.
	});

	return close;
}
