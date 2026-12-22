import { execFileSync } from 'node:child_process';
import {
	cpSync,
	mkdtempDisposableSync,
	readFileSync,
	readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { extension_directories } from '../files.ts';

export function check_installed_host(directory: string) {
	const tree = execFileSync(
		'npm',
		['ls', '--omit=dev', '--all', '--parseable'],
		{
			cwd: directory,
			encoding: 'utf8',
		},
	);

	for (const path of tree.trim().split('\n')) {
		const pkg = JSON.parse(
			readFileSync(join(path, 'package.json'), 'utf8'),
		);

		if (pkg.svarness?.extensions?.length)
			throw new Error(
				`The CLI installation includes an extension: ${pkg.name}`,
			);
	}
}

export function check_extensions(
	root: string,
	tarball: string,
	selected?: string,
) {
	const packages = extension_directories(root);

	if (selected !== undefined && !packages.includes(selected))
		throw new Error('Unknown extension: ' + selected);

	if (!packages.length)
		console.log('No independent extensions to check.');

	for (const folder of selected ? [selected] : packages) {
		console.log(`Checking ${folder} against ${basename(tarball)}`);

		using work = mkdtempDisposableSync(
			join(tmpdir(), 'svarness-package-'),
		);

		const cwd = join(work.path, 'extension');
		cpSync(resolve(root, folder), cwd, {
			recursive: true,
			filter: (path) =>
				!['node_modules', 'dist', 'build'].includes(basename(path)),
		});

		const options = {
			cwd,
			stdio: 'inherit',
			env: { ...process.env, NODE_PATH: '' },
		} as const;

		execFileSync(
			'npm',
			[
				'install',
				'--no-save',
				'--include=dev',
				'--no-audit',
				'--no-fund',
				resolve(tarball),
			],
			options,
		);

		for (const script of ['check:api', 'build', 'test'])
			execFileSync('npm', ['run', script], options);
	}
}

if (import.meta.main) {
	const [mode, directory, selected] = process.argv.slice(2);

	if (mode === 'host') check_installed_host(directory);
	else if (mode === 'extensions') {
		const archives = readdirSync(directory).filter((name) =>
			name.endsWith('.tgz'),
		);

		if (archives.length !== 1)
			throw new Error('Expected one packed CLI.');
		check_extensions(
			process.cwd(),
			join(directory, archives[0]),
			selected,
		);
	} else throw new Error('Expected host or extensions.');
}
