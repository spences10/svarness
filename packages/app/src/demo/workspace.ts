import {
	create_workspace_tools,
	workspace_env,
} from '@svarness/local';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import which from 'which';
import { make_changelog } from './changelog.ts';
import { sample_image } from './images.ts';

const greet_source =
	'export function greet(name: string) {\n\treturn "Hello";\n}\n';

const greet_test = `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { greet } from './greet.ts';\ntest('greets by name', () => assert.equal(greet('Ada'), 'Hello, Ada!'));\n`;

const exec_file = promisify(execFile);

function demo_git(cwd: string, ...args: string[]) {
	return exec_file(
		'git',
		[
			'-c',
			'user.name=Tour',
			'-c',
			'user.email=tour@example.invalid',
			'-c',
			'commit.gpgsign=false',
			...args,
		],
		{
			cwd,
			env: workspace_env({
				GIT_CONFIG_GLOBAL: '/dev/null',
				GIT_CONFIG_NOSYSTEM: '1',
			}),
		},
	);
}

async function seed_workspace(cwd: string) {
	const files: [string, string | Buffer][] = [
		[
			'README.md',
			'# Greeting demo\n\nAn offline workspace with a greeting function and a test.\n',
		],
		['greet.ts', greet_source],
		['greet.test.ts', greet_test],
		['CHANGELOG.md', make_changelog()],
		[sample_image.path, sample_image.data],
	];

	for (const [name, contents] of files) {
		await mkdir(dirname(join(cwd, name)), { recursive: true });
		await writeFile(join(cwd, name), contents);
	}

	if (!which.sync('git', { nothrow: true })) return false;

	try {
		await demo_git(cwd, 'init', '-q', '-b', 'main');
		await demo_git(cwd, 'add', '-A');
		await demo_git(cwd, 'commit', '-q', '-m', 'Initial commit');

		return true;
	} catch {
		return false;
	}
}

export async function create_demo_workspace() {
	const cwd = await mkdtemp(join(tmpdir(), 'svarness-demo-'));
	const cleanup = () => rm(cwd, { recursive: true, force: true });

	try {
		const tools = await create_workspace_tools(cwd);
		const has_git = await seed_workspace(cwd);

		return { cwd, tools, has_git, cleanup };
	} catch (error) {
		await cleanup();
		throw error;
	}
}
