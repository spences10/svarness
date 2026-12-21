import spinners from 'cli-spinners';
import { string_width } from '../string-width.ts';

function label(name: string) {
	return (
		name[0].toUpperCase() +
		name
			.slice(1)
			.replace(/([a-z])([A-Z0-9])/g, '$1 $2')
			.toLowerCase()
	);
}

// Keep the timer in the same column even when emoji have different widths.
function aligned(frames: string[]) {
	const widths = frames.map(string_width);
	const width = Math.max(...widths);

	return frames.map(
		(frame, i) => frame + ' '.repeat(width - widths[i]),
	);
}

// Show distinct styles before numbered variations in the preview list.
const variant = (name: string) => Number(/\d/.test(name));

export const composer_spinners = [
	...Object.entries(spinners)
		.sort(([a], [b]) => variant(a) - variant(b))
		.map(([value, { frames, interval }]) => ({
			value,
			label: label(value),
			frames: aligned(frames),
			interval,
		})),
	{ value: 'off', label: 'Off', frames: [], interval: 0 },
];
