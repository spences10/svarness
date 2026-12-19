import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { inspect_boundaries } from './boundaries.ts';
import { review } from './review.ts';

const root = resolve(import.meta.dirname, '../..');

function changed_files() {
	if (!existsSync(resolve(root, '.git'))) return [];
	const base = process.env.SVARNESS_REVIEW_BASE || 'HEAD';

	const paths = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' })
			.split('\0')
			.filter(Boolean);

	return [
		...paths('diff', '--name-only', '--no-renames', '-z', base, '--'),
		...paths('ls-files', '--others', '--exclude-standard', '-z'),
	];
}

const { issues, source_count, scripts } = inspect_boundaries(root);

const paths = process.argv
	.slice(2)
	.map((path) => relative(root, resolve(path)));

const focus = new Set(paths.length ? paths : changed_files());
const notes = review(scripts, focus, paths.length > 0);

if (notes.length)
	console.log(`Architecture review (advisory):\n${notes.join('\n')}`);

for (const issue of issues)
	console.error(`${issue.file}:${issue.line}: ${issue.message}`);

console.log(
	`Boundary checks: ${issues.length} violations in ${source_count} source files.`,
);

if (issues.length) process.exitCode = 1;
