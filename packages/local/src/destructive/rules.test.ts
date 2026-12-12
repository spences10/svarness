import {
	afterAll,
	beforeAll,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git_probe, max_checked_paths } from './git-state.ts';
import { destructive_reason } from './rules.ts';
import {
	overwrite_targets,
	shell_invocations,
} from './shell-words.ts';

let base: string;
let repo: string;
let clean_repo: string;
let scratch: string;

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', ['-C', cwd, ...args], { stdio: 'ignore' });

async function make_repo(dir: string, files: Record<string, string>) {
	await mkdir(dir, { recursive: true });
	git(dir, 'init', '-q');
	git(dir, 'config', 'user.email', 'test@example.com');
	git(dir, 'config', 'user.name', 'Test');
	git(dir, 'config', 'commit.gpgsign', 'false');

	for (const [name, text] of Object.entries(files)) {
		await mkdir(join(dir, name, '..'), { recursive: true });
		await writeFile(join(dir, name), text);
	}

	git(dir, 'add', '.');
	git(dir, 'commit', '-q', '-m', 'start');
}

beforeAll(async () => {
	base = realpathSync(
		await mkdtemp(join(tmpdir(), 'svarness-destructive-')),
	);
	repo = join(base, 'repo');
	clean_repo = join(base, 'clean');
	scratch = join(base, 'scratch');

	await make_repo(repo, {
		'tracked.txt': 'a\n',
		'dirty.txt': 'a\n',
		'src/a.ts': 'a\n',
		'src/b.ts': 'b\n',
		'.gitignore': 'dist/\n*.log\n',
	});
	await writeFile(join(repo, 'dirty.txt'), 'changed\n');
	await writeFile(join(repo, 'new.txt'), 'new\n');
	await writeFile(join(repo, '..notes'), 'untracked\n');
	await writeFile(join(repo, 'app.log'), 'log\n');
	await mkdir(join(repo, 'dist'));
	await writeFile(join(repo, 'dist/out.js'), 'out\n');

	await make_repo(clean_repo, { 'tracked.txt': 'a\n' });

	await mkdir(scratch);
	await writeFile(join(scratch, 'tmp.txt'), 'tmp\n');
});

afterAll(async () => {
	await rm(base, { recursive: true, force: true });
});

// Each command and the start of the reason it must give.
const flagged: [string, string][] = [
	['rm new.txt', 'rm deletes untracked files'],
	['rm ..notes', 'rm deletes untracked files'],
	['rm dirty.txt', 'rm deletes files with uncommitted changes'],
	['rm -rf dist', 'rm deletes ignored files'],
	['rm app.log tracked.txt', 'rm deletes ignored files'],
	['rm -rf .', 'rm deletes the repository'],
	['rm -rf .git', 'rm deletes the repository'],
	['rm -rf src/../..', 'rm deletes the repository'],
	['rm -rf *', 'rm deletes paths it cannot check'],
	['rm "$FILE"', 'rm deletes paths it cannot check'],
	['rm -rf ~/notes', 'rm deletes paths it cannot check'],
	['rm /etc/hostname', 'rm deletes files outside'],
	['unlink new.txt', 'unlink deletes untracked'],
	// Pipelines, separators, substitutions and wrappers.
	['ls | xargs rm', 'rm deletes paths it cannot check'],
	['ls | xargs -n 1 rm -f', 'rm deletes paths it cannot check'],
	['true && rm new.txt', 'rm deletes untracked'],
	['echo ok; rm new.txt', 'rm deletes untracked'],
	['echo $(rm new.txt)', 'rm deletes untracked'],
	['echo `rm new.txt`', 'rm deletes untracked'],
	['sudo rm new.txt', 'rm deletes untracked'],
	['sudo -u root rm new.txt', 'rm deletes untracked'],
	['env FOO=1 rm new.txt', 'rm deletes untracked'],
	['FOO=1 /bin/rm new.txt', 'rm deletes untracked'],
	['sh -c "rm new.txt"', 'rm deletes untracked'],
	["bash -lc 'echo hi && rm new.txt'", 'rm deletes untracked'],
	['eval rm new.txt', 'rm deletes untracked'],
	['nohup time nice -n 5 rm new.txt', 'rm deletes untracked'],
	['if true; then rm new.txt; fi', 'rm deletes untracked'],
	['find . -name x -exec rm {} \\;', 'rm deletes paths it cannot'],
	['find . -name "*.tmp" -delete', 'find -delete'],
	// Overwrites.
	['echo hi > dirty.txt', 'redirect > overwrites files with'],
	['echo hi >new.txt', 'redirect > overwrites untracked'],
	['cmd 2> app.log', 'redirect > overwrites ignored'],
	['cat > new.txt <<EOF\nhello\nEOF', 'redirect > overwrites'],
	["sed -i 's/a/b/' new.txt", 'sed -i edits untracked'],
	["sed -i.bak -e 's/a/b/' dirty.txt", 'sed -i edits files with'],
	// Git.
	['git clean -fd', 'git clean'],
	['git clean --force', 'git clean'],
	['git reset --hard', 'git reset --hard'],
	['git reset --hard HEAD~1', 'git reset --hard'],
	['git checkout .', 'git checkout .'],
	['git restore .', 'git restore .'],
	['git push --force', 'git push --force'],
	['git push -f origin main', 'git push --force'],
	['git push --force-with-lease', 'git push --force'],
	['git push origin +main', 'git push --force'],
	['git -C . push --force', 'git push --force'],
	['git push origin --delete feat', 'git push --delete'],
	['git push origin :feat', 'git push --delete'],
	['git branch -D feat', 'git branch -D'],
	['git branch --delete --force feat', 'git branch -D'],
	['git stash drop', 'git stash drop'],
	['git stash clear', 'git stash drop'],
	['git rm -f tracked.txt', 'git rm -f'],
	['git rm dirty.txt', 'git rm deletes files with uncommitted'],
	// Other tools.
	['rsync -a --delete a/ b/', 'rsync --delete'],
	['truncate -s 0 tracked.txt', 'truncate'],
	['dd if=/dev/zero of=disk.img', 'dd of='],
	['mkfs.ext4 /dev/sdb1', 'disk tool'],
	['psql -c "DROP TABLE users"', 'database CLI'],
	['sqlite3 app.db "delete from users"', 'database CLI'],
	['npx prisma migrate reset', 'prisma'],
	['dropdb app', 'dropdb'],
	['redis-cli FLUSHALL', 'redis-cli flush'],
	['docker system prune -af', 'docker system prune'],
	['terraform destroy', 'terraform destroy'],
	['aws s3 rm s3://bucket/x --recursive', 'aws s3 rm --recursive'],
	['kubectl delete pod web', 'kubectl delete'],
];

const unflagged: string[] = [
	'rm tracked.txt',
	'rm -r src',
	'rm src/a.ts src/b.ts',
	'rm -f missing.txt',
	'git rm tracked.txt',
	'git rm --cached new.txt',
	"sed -i 's/a/b/' tracked.txt",
	"sed -e 's/a/b/' new.txt",
	'echo hi > tracked.txt',
	'echo hi > fresh.txt',
	'echo hi >> new.txt',
	'echo hi > /dev/null',
	'pnpm test 2>&1 | tail',
	'echo "rm -rf /"',
	"grep -r 'rm -rf' .",
	'cat <<EOF\nrm -rf new.txt\nEOF',
	'git status',
	'git push',
	'git push -u origin feat',
	'git branch -d merged',
	'git stash list',
	'git clean -n',
	'git checkout main',
	'find . -name x',
	'ls -la',
	'kubectl get pods',
	'terraform plan',
	'psql -c "select 1"',
];

test.each(flagged)('flags %p', async (command, reason) => {
	expect(await destructive_reason(command, repo)).toStartWith(reason);
});

test.each(unflagged)('does not flag %p', async (command) => {
	expect(await destructive_reason(command, repo)).toBeUndefined();
});

test('an absolute path in the temp folder, outside the repository, may be deleted', async () => {
	const file = join(scratch, 'tmp.txt');

	expect(
		await destructive_reason(`rm ${file}`, repo),
	).toBeUndefined();
	// Not relative, and not the folder holding the repository.
	expect(
		await destructive_reason('rm ../scratch/tmp.txt', repo),
	).toStartWith('rm deletes files outside');
	expect(
		await destructive_reason(`rm -rf ${base}`, repo),
	).toStartWith('rm deletes the repository');
});

test('an inherited clean checkout cannot hide dirty files from the probe', async (ctx) => {
	ctx.onTestFinished(() => void vi.unstubAllEnvs());
	const other = join(clean_repo, '.git');
	vi.stubEnv('GIT_DIR', other);
	vi.stubEnv('GIT_COMMON_DIR', other);
	vi.stubEnv('GIT_WORK_TREE', clean_repo);
	vi.stubEnv('GIT_INDEX_FILE', join(other, 'index'));

	const probe = git_probe(repo);
	expect(await probe.dirty()).toBe(true);
	expect(await probe.states(['dirty.txt', 'tracked.txt'])).toEqual([
		'dirty',
		'clean',
	]);
});

test('hard resets and discards are not flagged when nothing is uncommitted', async () => {
	for (const command of [
		'git reset --hard',
		'git checkout .',
		'git restore .',
	])
		expect(
			await destructive_reason(command, clean_repo),
		).toBeUndefined();

	// Untracked files are not touched by a reset.
	await writeFile(join(clean_repo, 'new.txt'), 'new\n');
	expect(
		await destructive_reason('git reset --hard', clean_repo),
	).toBeUndefined();
	await rm(join(clean_repo, 'new.txt'));
});

test('outside a Git repository every existing path is unrecoverable', async () => {
	expect(await destructive_reason('rm tmp.txt', scratch)).toStartWith(
		'rm deletes files outside',
	);
	expect(
		await destructive_reason('rm missing.txt', scratch),
	).toBeUndefined();
});

test('too many paths are not checked one by one', async () => {
	const many = Array.from(
		{ length: max_checked_paths + 1 },
		() => 'tracked.txt',
	);

	expect(await git_probe(repo).states(many)).toEqual(
		many.map(() => 'unknown'),
	);
});

test('a failing probe makes path rules review', async () => {
	const probe = {
		states: async (paths: readonly string[]) =>
			paths.map(() => 'unknown' as const),
		dirty: async () => true,
	};

	expect(
		await destructive_reason('rm tracked.txt', repo, probe),
	).toStartWith('rm deletes paths it cannot check');
	expect(
		await destructive_reason('git reset --hard', repo, probe),
	).toStartWith('git reset --hard');
});

test('commands that need no Git answer do not ask it', async () => {
	let asked = 0;

	const probe = {
		states: async (paths: readonly string[]) => {
			asked++;

			return paths.map(() => 'clean' as const);
		},
		dirty: async () => {
			asked++;

			return false;
		},
	};

	await destructive_reason('pnpm test && git status', repo, probe);
	expect(asked).toBe(0);
});

test('shell words: wrappers, heredocs and redirects', () => {
	expect(
		shell_invocations('sudo env A=1 xargs -I{} sh -c "rm {}"').map(
			(i) => i.command,
		),
	).toEqual(['xargs', 'sh', 'rm']);
	expect(shell_invocations('git -C repo push -f')).toEqual([
		{ command: 'git', args: ['push', '-f'] },
	]);
	expect(overwrite_targets('a > b 2> c >> d &> e 2>&1')).toEqual([
		'b',
		'c',
		'e',
	]);
	expect(overwrite_targets('a &>> log')).toEqual([]);
});
