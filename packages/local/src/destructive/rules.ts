// Which rule, if any, says a command may destroy work Git cannot
// restore. A library: nothing in svarness calls it; an extension can.
// Ported from pi-confirm-destructive
// (../my-pi/packages/pi-confirm-destructive/src/destructive/assessors.ts).
import {
	git_probe,
	type GitProbe,
	type PathState,
} from './git-state.ts';
import {
	overwrite_targets,
	shell_invocations,
	type Invocation,
} from './shell-words.ts';

// A rule that matches whatever the files' state.
type Fixed = {
	rule: string;
	why: string;
	test: (command: string, args: readonly string[]) => boolean;
};

const lower = (args: readonly string[]) =>
	args.map((arg) => arg.toLowerCase());

const has_run = (args: readonly string[], run: readonly string[]) =>
	args.some((_, i) => run.every((word, j) => args[i + j] === word));

// The letters of short options: `-fdx` gives `fdx`.
const letters = (args: readonly string[]) =>
	args
		.flatMap((arg) => (/^-[^-]/.test(arg) ? [arg.slice(1)] : []))
		.join('');

const git_sub =
	(sub: string) => (command: string, args: readonly string[]) =>
		command === 'git' && args[0] === sub;

const sql_change =
	/\b(drop|delete\s+from|truncate|alter\s+table|update\s+\S+\s+set)\b/i;

const fixed_rules: readonly Fixed[] = [
	{
		rule: 'git rm -f',
		why: 'force-removes files from Git',
		test: (c, a) =>
			git_sub('rm')(c, a) &&
			a.some((arg) => arg === '--force' || /^-[^-]*f/.test(arg)),
	},
	{
		rule: 'git push --force',
		why: 'overwrites remote history',
		test: (c, a) =>
			git_sub('push')(c, a) &&
			a.some(
				(arg) =>
					/^--force(-with-lease|-if-includes)?(=|$)/.test(arg) ||
					/^-[^-]*f/.test(arg) ||
					/^\+./.test(arg),
			),
	},
	{
		rule: 'git push --delete',
		why: 'deletes a remote branch or tag',
		test: (c, a) =>
			git_sub('push')(c, a) &&
			(a.includes('--delete') ||
				letters(a.slice(1)).includes('d') ||
				a.some((arg) => /^:[^:]/.test(arg))),
	},
	{
		rule: 'git clean',
		why: 'deletes untracked files',
		test: (c, a) =>
			git_sub('clean')(c, a) &&
			(a.includes('--force') || letters(a.slice(1)).includes('f')),
	},
	{
		rule: 'git stash drop',
		why: 'deletes stash entries',
		test: (c, a) =>
			git_sub('stash')(c, a) &&
			['drop', 'clear'].includes(a[1] ?? ''),
	},
	{
		rule: 'git branch -D',
		why: 'force-deletes a branch',
		test: (c, a) => {
			const opts = letters(lower(a.slice(1)));

			return (
				git_sub('branch')(c, a) &&
				(a.includes('-D') ||
					(a.includes('--delete') && a.includes('--force')) ||
					(opts.includes('d') && opts.includes('f')))
			);
		},
	},
	{
		rule: 'find -delete',
		why: 'deletes the files it finds',
		test: (c, a) => c === 'find' && a.includes('-delete'),
	},
	{
		rule: 'rsync --delete',
		why: 'deletes destination files',
		test: (c, a) =>
			c === 'rsync' && a.some((arg) => arg.startsWith('--delete')),
	},
	{
		rule: 'truncate',
		why: 'empties files',
		test: (c, a) =>
			c === 'truncate' &&
			/(^|\s)(-s\s*0|--size(=|\s+)0)(\s|$)/.test(a.join(' ')),
	},
	{
		rule: 'dd of=',
		why: 'overwrites a device or file',
		test: (c, a) =>
			c === 'dd' && a.some((arg) => arg.startsWith('of=')),
	},
	{
		rule: 'disk tool',
		why: 'changes disks or file systems',
		test: (c) => /^(mkfs(\..+)?|fdisk|parted|wipefs)$/.test(c),
	},
	{
		rule: 'prisma',
		why: 'may reset or change the database',
		test: (c, a) => {
			const l = lower(a);

			return (
				c === 'prisma' &&
				(has_run(l, ['migrate', 'reset']) ||
					has_run(l, ['db', 'execute']) ||
					(has_run(l, ['db', 'push']) && l.includes('--force-reset')))
			);
		},
	},
	{
		rule: 'database CLI',
		why: 'runs SQL that drops, deletes or changes data',
		test: (c, a) =>
			['psql', 'mysql', 'mariadb', 'sqlite3'].includes(c) &&
			sql_change.test(a.join(' ')),
	},
	{
		rule: 'dropdb',
		why: 'drops a PostgreSQL database',
		test: (c) => c === 'dropdb',
	},
	{
		rule: 'redis-cli flush',
		why: 'deletes Redis data',
		test: (c, a) =>
			c === 'redis-cli' &&
			lower(a).some((arg) => arg === 'flushall' || arg === 'flushdb'),
	},
	{
		rule: 'docker system prune',
		why: 'deletes unused Docker data',
		test: (c, a) =>
			c === 'docker' && has_run(lower(a), ['system', 'prune']),
	},
	{
		rule: 'terraform destroy',
		why: 'destroys infrastructure',
		test: (c, a) => c === 'terraform' && lower(a).includes('destroy'),
	},
	{
		rule: 'aws s3 rm --recursive',
		why: 'deletes S3 objects',
		test: (c, a) =>
			c === 'aws' &&
			has_run(lower(a), ['s3', 'rm']) &&
			a.includes('--recursive'),
	},
	{
		rule: 'kubectl delete',
		why: 'deletes Kubernetes resources',
		test: (c, a) => c === 'kubectl' && lower(a).includes('delete'),
	},
];

// Files a command removes or rewrites, checked against Git.
type PathRule = { rule: string; verb: string; paths: string[] };

// A rule that matters only when tracked files have uncommitted changes.
type DirtyRule = { rule: string; why: string };

const operands = (args: readonly string[]) =>
	args.filter((arg) => arg !== '--' && !arg.startsWith('-'));

// The files `sed -i` edits: after the script, unless -e or -f gives it.
function sed_files(args: readonly string[]) {
	const files: string[] = [];
	let script_given = false;

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];

		if (['-e', '-f', '--expression', '--file'].includes(arg)) {
			script_given = true;
			i++;
		} else if (/^--(expression|file)=/.test(arg)) script_given = true;
		else if (!arg.startsWith('-') || arg === '-') files.push(arg);
	}

	return script_given ? files : files.slice(1);
}

const in_place = (arg: string) =>
	/^-[^-]*i/.test(arg) || /^--in-place(=|$)/.test(arg);

function path_rules(
	command: string,
	invocations: readonly Invocation[],
) {
	const rules: PathRule[] = [];

	for (const { command: name, args } of invocations) {
		if (['rm', 'rmdir', 'shred', 'unlink'].includes(name))
			rules.push({
				rule: name,
				verb: 'deletes',
				paths: operands(args),
			});

		// `--cached` leaves the working file.
		if (
			name === 'git' &&
			args[0] === 'rm' &&
			!args.includes('--cached')
		)
			rules.push({
				rule: 'git rm',
				verb: 'deletes',
				paths: operands(args.slice(1)),
			});

		if (name === 'sed' && args.some(in_place))
			rules.push({
				rule: 'sed -i',
				verb: 'edits',
				paths: sed_files(args),
			});
	}

	const targets = overwrite_targets(command).filter(
		(path) => !path.startsWith('/dev/'),
	);

	if (targets.length)
		rules.push({
			rule: 'redirect >',
			verb: 'overwrites',
			paths: targets,
		});

	return rules;
}

function dirty_rules(invocations: readonly Invocation[]) {
	return invocations.flatMap(({ command, args }): DirtyRule[] => {
		if (command !== 'git') return [];

		if (args[0] === 'reset' && args.includes('--hard'))
			return [
				{
					rule: 'git reset --hard',
					why: 'discards uncommitted changes',
				},
			];

		if (
			['checkout', 'restore'].includes(args[0]) &&
			args.at(-1) === '.'
		)
			return [
				{
					rule: `git ${args[0]} .`,
					why: 'discards uncommitted changes',
				},
			];

		return [];
	});
}

// What is lost, worst first.
const losses: readonly [PathState, string][] = [
	['repo', 'the repository or its .git'],
	['ignored', 'ignored files Git cannot restore'],
	['untracked', 'untracked files Git cannot restore'],
	['dirty', 'files with uncommitted changes'],
	['outside', 'files outside the Git repository'],
	[
		'unknown',
		'paths it cannot check (globs, variables or many paths)',
	],
];

// Paths Git restores, or that hold nothing to lose.
const safe = new Set<PathState>(['clean', 'missing', 'temp']);

async function path_reason(
	rules: readonly PathRule[],
	probe: GitProbe,
) {
	const all = rules.flatMap((r) => r.paths);
	const states = all.length ? await probe.states(all) : [];
	let at = 0;

	for (const { rule, verb, paths } of rules) {
		const mine = paths.length
			? states.slice(at, (at += paths.length))
			: ['unknown' as const];

		if (mine.every((s) => safe.has(s))) continue;
		const loss = losses.find(([state]) => mine.includes(state));

		return `${rule} ${verb} ${loss?.[1] ?? 'files Git cannot restore'}`;
	}

	return undefined;
}

/**
 * Why `command`, run in the folder `cwd`, may destroy work Git cannot
 * restore, naming the rule that matched; undefined when no rule matches.
 * Text matching and a few `git` calls: the command is not run.
 */
export async function destructive_reason(
	command: string,
	cwd: string,
	probe: GitProbe = git_probe(cwd),
) {
	const invocations = shell_invocations(command);

	for (const { command: name, args } of invocations) {
		const hit = fixed_rules.find((r) => r.test(name, args));

		if (hit) return `${hit.rule} ${hit.why}`;
	}

	const by_path = await path_reason(
		path_rules(command, invocations),
		probe,
	);

	if (by_path) return by_path;
	const [dirty] = dirty_rules(invocations);

	if (dirty && (await probe.dirty()))
		return `${dirty.rule} ${dirty.why}`;

	return undefined;
}
