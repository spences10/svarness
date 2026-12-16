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
