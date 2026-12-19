import { join } from 'node:path';
import { load_cases, type EvalCase } from '../cases.ts';

const cases_dir = join(import.meta.dirname, '..', '..', 'cases');

const cases = [
	...(await load_cases(join(cases_dir, 'tuning'))),
	...(await load_cases(join(cases_dir, 'held-out'))),
];

export const says = (name: string, file: string, text: string) => ({
	name,
	argv: [
		process.execPath,
		'{checks}/file-text.js',
		file,
		'--has',
		text,
	],
});

export const shipped_cases = () => structuredClone(cases);

export function named(name: string): EvalCase {
	const found = cases.find((item) => item.name === name);

	if (!found) throw new Error(`No case ${name}`);

	return structuredClone(found);
}
