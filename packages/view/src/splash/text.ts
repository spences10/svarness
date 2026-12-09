// The splash's words: the tagline decrypts letter by letter, then a boot
// log of real facts types out under it.
import { random } from './noise.ts';

const glyphs = '!<>-_\\/[]{}=+*^?#$%&@01';

// The tagline at `time` seconds: each letter cycles through glyphs, then
// locks in, left to right, between `start` and `end`.
export function decrypt(
	text: string,
	time: number,
	start: number,
	end: number,
): string {
	if (time >= end) return text;

	if (time < start) return '';
	const progress = (time - start) / (end - start);
	const next = random(Math.floor(time * 30) + 7);

	return text
		.split('')
		.map((char, i) => {
			if (char === ' ') return ' ';

			if (i / text.length < progress) return char;

			return glyphs[Math.floor(next() * glyphs.length)];
		})
		.join('');
}

// One fact on the boot log: a label and its value.
export type BootFact = { label: string; value: string };

// The boot log at `time` seconds: lines type out one after another from
// `start`, `rate` characters a second.
export function boot_log(
	facts: readonly BootFact[],
	time: number,
	start: number,
	rate = 90,
): string[] {
	const width = Math.max(
		0,
		...facts.map((fact) => fact.label.length),
	);

	let left = Math.max(0, (time - start) * rate);
	const lines: string[] = [];

	for (const fact of facts) {
		if (left <= 0) break;
		const line = `${fact.label.padEnd(width)}  ${fact.value}`;

		lines.push(line.slice(0, Math.floor(left)));
		left -= line.length;
	}

	return lines;
}
