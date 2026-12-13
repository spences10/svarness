/**
 * A scene's waits. Still (for the stills script), every wait is
 * skipped; paused (the site's play button), every wait holds until
 * resumed, so the scene stops where it is.
 */
import type { ReelControls } from './types.ts';

/** How often a paused wait checks whether it may go on. */
const step_ms = 50;

export const timer = (ms: number) =>
	new Promise<void>((done) => setTimeout(done, ms));

export function create_clock(still: boolean) {
	let held: Promise<void> | undefined;
	let release: (() => void) | undefined;

	/** Waits `ms` of playing time, in short steps so a pause holds it. */
	async function sleep(ms: number) {
		if (still) return;

		for (let left = ms; left > 0; left -= step_ms) {
			if (held) await held;
			await timer(Math.min(left, step_ms));
		}

		if (held) await held;
	}

	const controls: ReelControls = {
		pause() {
			held ??= new Promise((done) => (release = done));
		},
		resume() {
			release?.();
			held = undefined;
		},
	};

	return { sleep, controls };
}
