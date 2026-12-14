import type {
	ReelRecording,
	ReelRow,
} from '@svarness/presentation/reels';

// Only look for the block-art sign in the opening frame. Later replies
// can contain block characters too, for example in a chart.
function opening_sign(recording: ReelRecording) {
	const { cw, ch, width, height, rows } = recording;

	const sign = recording.frames[0][1].flatMap(([index, row]) => {
		const text = row
			.map(([, value]) => value)
			.join('')
			.trim();

		return /^[▀▄█▌▐▖-▟]+$/u.test(text)
			? [{ index, row, cols: text.length }]
			: [];
	});

	const first = sign.at(0);

	if (!first) return;
	const side = Math.min(first.cols * cw, sign.length * ch);
	const top = (height - rows * ch) / 2 + first.index * ch;

	return {
		sign,
		left: (width - side) / 2,
		top: top + (sign.length * ch - side) / 2,
		side,
	};
}

/** Expand only the row references, keeping unchanged spans shared. */
export function pictures(recording: ReelRecording) {
	const rows: ReelRow[] = [];
	const opening = opening_sign(recording);

	return recording.frames.map(([tick, changes, cursor, mouse]) => {
		for (const [index, row] of changes) rows[index] = row;

		// The logo stays in place while the prompt is typed.
		const splash = opening?.sign.every(
			({ index, row }) => rows[index] === row,
		)
			? opening
			: undefined;

		return { tick, rows: rows.slice(), cursor, mouse, splash };
	});
}

export type ReelPicture = ReturnType<typeof pictures>[number];
