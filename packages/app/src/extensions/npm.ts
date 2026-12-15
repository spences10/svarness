import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec_npm = promisify(execFile);

// Resolve releases with the user's npm settings in an isolated prefix.
export async function fetch_extension(
	cwd: string,
	name: string,
	pin?: string,
) {
	writeFileSync(join(cwd, 'package.json'), '{"private":true}\n', {
		flag: 'wx',
	});

	await exec_npm(
		'npm',
		[
			'install',
			'--prefix',
			cwd,
			'--no-workspaces',
			'--ignore-scripts',
			'--no-fund',
			'--no-audit',
			'--save-exact',
			'--no-bin-links',
			'--allow-git=none',
			'--allow-directory=none',
			'--allow-file=none',
			'--allow-remote=none',
			pin ? `${name}@${pin}` : name,
		],
		{ cwd, timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
	);
}
