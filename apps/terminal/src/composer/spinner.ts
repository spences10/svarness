import { composer_spinners } from '@svarness/app/composer/spinners';
import { ticker } from '@svarness/ui';

// Only visible previews and a working composer subscribe to the clock.
const clocks = new Map<number, () => number>();

function frame(interval: number) {
	let tick = clocks.get(interval);

	if (!tick) {
		tick = ticker(interval);
		clocks.set(interval, tick);
	}

	return tick();
}

export function composer_spinner(
	name: string,
	reduced_motion: boolean,
) {
	const spinner = composer_spinners.find((s) => s.value === name);

	if (!spinner?.frames.length) return '';
	const { frames, interval } = spinner;

	return frames[reduced_motion ? 0 : frame(interval) % frames.length];
}

export function spinner_previews(reduced_motion: () => boolean) {
	return composer_spinners.map(({ value, label }) => ({
		id: value,
		label,
		search: value,
		get description() {
			return composer_spinner(value, reduced_motion());
		},
	}));
}
