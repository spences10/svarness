import type { Settings } from '@svarness/app/settings/settings.svelte';
import type {
	CliRenderer,
	TerminalColors,
} from 'opentui-svelte/core';

export function sync_terminal_background(
	renderer: CliRenderer,
	settings: Settings,
) {
	const { driver } = renderer.nativeScene;
	let closed = false;
	let stop: (() => void) | undefined;

	function set(color: string) {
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

	function close() {
		if (closed) return;
		closed = true;
		renderer.off('destroy', close);
		stop?.();
	}

	renderer.once('destroy', close);
	void renderer.getPalette({ size: 1 }).then(start, () => {});

	return close;
}
