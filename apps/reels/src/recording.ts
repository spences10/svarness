import type { ReelRecording, ReelRow } from '@svarness/view/reels';

/** Expand only the row references, keeping unchanged spans shared. */
export function pictures(recording: ReelRecording) {
	const rows: ReelRow[] = [];

	return recording.frames.map(([tick, changes, cursor, mouse]) => {
		for (const [index, row] of changes) rows[index] = row;

		return { tick, rows: rows.slice(), cursor, mouse };
	});
}

export type ReelPicture = ReturnType<typeof pictures>[number];
