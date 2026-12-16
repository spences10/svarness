import { basename, dirname } from 'node:path';
import { prefix_group_exempt, prefix_group_limit } from './policy.ts';

export type LayoutIssue = {
	file: string;
	line: number;
	message: string;
};

const stem_of = (path: string) => basename(path).split('.')[0] ?? '';

export function prefix_group_issues(
	paths: readonly string[],
): LayoutIssue[] {
	const groups = new Map<string, Map<string, string>>();

	for (const path of [...paths].sort()) {
		const stem = stem_of(path);
		const cut = stem.indexOf('-');

		if (cut < 1 || stem.startsWith('+')) continue;
		const directory = dirname(path);
		const prefix = stem.slice(0, cut);

		if (basename(directory) === prefix) continue;
		const key = `${directory}/${prefix}`;
		const stems = groups.get(key) ?? new Map<string, string>();

		if (!stems.has(stem)) stems.set(stem, path);
		groups.set(key, stems);
	}

	const issues: LayoutIssue[] = [];

	for (const [key, stems] of groups) {
		const first = stems.values().next().value;

		if (stems.size < prefix_group_limit || first === undefined)
			continue;

		if (
			prefix_group_exempt.some(
				(entry) => key === `${entry.directory}/${entry.prefix}`,
			)
		)
			continue;
		const prefix = basename(key);

		issues.push({
			file: first,
			line: 1,
			message: `${stems.size} files in ${dirname(key)}/ start with "${prefix}-". Move them into ${key}/ and drop the prefix from their names.`,
		});
	}

	return issues;
}
