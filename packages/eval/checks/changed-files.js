// Fails when the working tree differs from its last commit anywhere but
// the allowed paths. A path ending in `/` allows everything under it.
// Needs the case's `setup` to have committed the fixture.
// Usage: node changed-files.js [allowed path...]
import { execFileSync } from 'node:child_process';

const allowed_paths = process.argv.slice(2);

const status = execFileSync(
	'git',
	['status', '--porcelain', '--untracked-files=all'],
	{ encoding: 'utf8' },
);

const changed = status
	.split('\n')
	.filter(Boolean)
	.map((line) => line.slice(3));

const stray = changed.filter(
	(path) =>
		!allowed_paths.some((ok) =>
			ok.endsWith('/') ? path.startsWith(ok) : path === ok,
		),
);

if (stray.length) {
	console.error(`Unexpected changes: ${stray.join(', ')}`);
	process.exit(1);
}
