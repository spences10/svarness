import type { ThemeData } from '../theme/palettes.ts';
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

export type SplashFact = { label: string; value: string };

export const splash_facts = (about: {
	version: string;
	node: string;
	workspace: string;
}): SplashFact[] => [
	{
		label: splash_labels.version,
		value: `svarness ${about.version}`,
	},
	{ label: splash_labels.runtime, value: `Node ${about.node}` },
	{ label: splash_labels.workspace, value: about.workspace },
];

const typing_rate = 90;

export const facts_typed_in = (facts: readonly SplashFact[]) =>
	facts.reduce(
		(total, fact) => total + fact.label.length + fact.value.length,
		0,
	) / typing_rate;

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

export const fact_colors = (
	facts: readonly SplashFact[],
	theme: Pick<ThemeData, 'accent' | 'success' | 'warning'>,
) =>
	gradient(
		[theme.accent, theme.success, theme.warning],
		Math.max(1, ...facts.map((fact) => fact.value.length)),
	);
