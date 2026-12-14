// The lines under the splash sign: facts about this start, typed out one
// after another once the sign is lit.
import type { ThemeData } from '../theme.ts';
import { gradient } from './color.ts';

export const splash_choices = [
	{ value: 'on', label: 'On' },
	{ value: 'still', label: 'No animation' },
	{ value: 'off', label: 'Off' },
] as const;

export const splash_labels = {
	version: 'version',
	runtime: 'runtime',
	workspace: 'workspace',
} as const;

// One line: a label and its value.
export type SplashFact = { label: string; value: string };

export const splash_facts = (about: {
	version: string;
	// The Node version the app runs on.
	node: string;
	// The workspace folder's name.
	workspace: string;
}): SplashFact[] => [
	{
		label: splash_labels.version,
		value: `svarness ${about.version}`,
	},
	{ label: splash_labels.runtime, value: `Node ${about.node}` },
	{ label: splash_labels.workspace, value: about.workspace },
];

// Characters typed a second.
const typing_rate = 90;

// Seconds the facts take to type out.
export const facts_typed_in = (facts: readonly SplashFact[]) =>
	facts.reduce(
		(total, fact) => total + fact.label.length + fact.value.length,
		0,
	) / typing_rate;

// The facts as typed `seconds` after they start: labels padded to one
// width, each line finished before the next begins. Lines not yet
// started are empty, so the block keeps its height.
export function typed_facts(
	facts: readonly SplashFact[],
	seconds: number,
): SplashFact[] {
	const width =
		Math.max(0, ...facts.map((fact) => fact.label.length)) + 2;

	let left = Math.max(0, Math.floor(seconds * typing_rate));

	return facts.map((fact) => {
		const label = fact.label.slice(0, left);

		left = Math.max(0, left - fact.label.length);
		const value = fact.value.slice(0, left);

		left = Math.max(0, left - fact.value.length);

		return { label: label && label.padEnd(width), value };
	});
}

// The colour of each column of the values: the theme's accent, success
// and warning colours run across the longest value, so the lines share
// one gradient.
export const fact_colors = (
	facts: readonly SplashFact[],
	theme: Pick<ThemeData, 'accent' | 'success' | 'warning'>,
) =>
	gradient(
		[theme.accent, theme.success, theme.warning],
		Math.max(1, ...facts.map((fact) => fact.value.length)),
	);
