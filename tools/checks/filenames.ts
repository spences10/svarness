import { basename } from 'node:path';
import { vendored_paths } from './policy.ts';

export type FileNameIssue = {
	file: string;
	line: number;
	message: string;
};

const conventional = new Set([
	'AGENTS.md',
	'CHANGELOG.md',
	'CLAUDE.md',
	'CONTRIBUTING.md',
	'LICENSE',
	'README.md',
	'UPSTREAM.md',
]);

const kebab_case = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function kebab_file_name(name: string) {
	const [base = '', ...suffixes] = name.split('.');

	return (
		kebab_case.test(base) &&
		suffixes.every((part) => kebab_case.test(part))
	);
}

export function file_name_issues(
	paths: readonly string[],
): FileNameIssue[] {
	const issues: FileNameIssue[] = [];

	for (const path of paths) {
		const name = basename(path);

		if (
			name.startsWith('+') ||
			name.startsWith('.') ||
			conventional.has(name) ||
			vendored_paths.some((prefix) => path.startsWith(prefix))
		)
			continue;

		if (!kebab_file_name(name))
			issues.push({
				file: path,
				line: 1,
				message: `File names use kebab-case (${name}); rename it to lowercase words joined by "-".`,
			});
	}

	return issues;
}
