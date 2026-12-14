import {
	has_control,
	inside,
	invalid_path_chars,
	read_bytes,
	redact_text,
} from '@svarness/local';
import { built_in_tool_names } from '@svarness/model';
import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import * as v from 'valibot';
import type { EvalCase } from './cases.ts';

export type CheckpointRecorder = (
	eval_case: EvalCase,
	dir: string,
	round: readonly unknown[],
	session_id: string,
) => string | undefined;

const max_checkpoint_paths = 1_000;
const max_fixture_bytes = 8 * 1024 * 1024;

// Never interpolate arbitrary model-supplied names into the next prompt.
const failed_result = v.object({
	role: v.literal('toolResult'),
	isError: v.literal(true),
	toolName: v.fallback(v.picklist(built_in_tool_names), 'unknown'),
});

function failed_tools(round: readonly unknown[]) {
	const names = new Set<string>();

	for (const part of round) {
		const parsed = v.safeParse(failed_result, part);

		if (parsed.success) names.add(parsed.output.toolName);
	}

	return [...names];
}

function check_text(text: string) {
	if (redact_text(text).count)
		throw new Error('Checkpoint refused: possible secret detected.');
}

function check_case(item: EvalCase) {
	check_text(item.prompt);

	for (const { name, argv } of item.checks) {
		if (argv.some((arg) => arg.includes('{case}')))
			throw new Error(
				'Checkpoints do not support checks that reference {case}.',
			);

		check_text(name);
		argv.forEach(check_text);
	}
}

function checkpoint_git(cwd: string, ...args: string[]) {
	const result = spawnSync(
		'git',
		['-c', 'core.fsmonitor=false', ...args],
		{
			cwd,
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
				GIT_OPTIONAL_LOCKS: '0',
			},
			timeout: 5_000,
			maxBuffer: read_bytes,
		},
	);

	if (result.error || result.status !== 0 || !isUtf8(result.stdout))
		throw new Error(
			'Git could not list the checkpoint files safely.',
		);

	return result.stdout.toString();
}

const excluded = [
	'.git',
	'node_modules',
	'.svarness',
	'.npmrc',
	'.netrc',
];

// A fixture is not usually a repository. Use an empty index outside it
// so Git applies even nested .gitignore files without modifying the input.
function checkpoint_paths(
	dir: string,
	target: string,
	item: EvalCase,
) {
	const args: string[] = [];
	const empty = join(target, '.git');

	if (item.start.kind === 'fixture') {
		checkpoint_git(
			target,
			'init',
			'-q',
			'--bare',
			'--template=',
			empty,
		);
		args.push(`--git-dir=${empty}`, `--work-tree=${dir}`);
	} else if (
		checkpoint_git(dir, 'rev-parse', '--show-toplevel').trimEnd() !==
		dir
	)
		throw new Error(
			'A base checkpoint needs the Git repository root.',
		);

	const paths = checkpoint_git(
		dir,
		...args,
		'ls-files',
		'-z',
		'--cached',
		'--others',
		'--exclude-standard',
		...excluded.map((name) => `--exclude=${name}`),
		'--exclude=.env*',
	)
		.split('\0')
		.filter(Boolean);

	if (item.start.kind === 'fixture')
		rmSync(empty, { recursive: true });

	if (paths.length > max_checkpoint_paths)
		throw new Error(
			`Checkpoint exceeds ${max_checkpoint_paths} paths.`,
		);

	return paths;
}

function copy_checkpoint_file(
	file: string,
	to: string,
	remaining: number,
) {
	const fd = openSync(
		file,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	try {
		const opened = fstatSync(fd);
		const { mode, size, nlink } = opened;

		if (!opened.isFile() || nlink !== 1)
			throw new Error(
				'Checkpoint cannot copy special files or hard links.',
			);

		if (size > read_bytes || size > remaining)
			throw new Error(
				'Checkpoint exceeds 1 MiB per file or 8 MiB total.',
			);

		const data = Buffer.alloc(size + 1);

		if (readSync(fd, data) !== size)
			throw new Error('A checkpoint file changed during capture.');
		const bytes = data.subarray(0, size);
		const text = bytes.toString();

		if (!isUtf8(bytes) || has_control(text, true))
			throw new Error('Checkpoint supports only UTF-8 text files.');
		check_text(text);

		mkdirSync(dirname(to), { recursive: true });
		writeFileSync(to, bytes, {
			flag: 'wx',
			mode: mode & 0o111 ? 0o755 : 0o644,
		});

		return size;
	} finally {
		closeSync(fd);
	}
}

function save_fixture(dir: string, target: string, item: EvalCase) {
	const fixture = join(target, 'fixture');
	mkdirSync(fixture);
	let remaining = max_fixture_bytes;

	for (const path of checkpoint_paths(dir, target, item)) {
		const parts = path.split('/');

		if (
			invalid_path_chars(path) ||
			parts.includes('..') ||
			path.startsWith('/')
		)
			throw new Error('Unsafe checkpoint file name.');

		// Git's --exclude flags only apply to untracked files.
		if (
			parts.some((p) => excluded.includes(p) || p.startsWith('.env'))
		)
			continue;
		check_text(path);
		const file = join(dir, path);

		// Tracked paths may be deleted or behind a replacement symlink.
		if (
			!lstatSync(file, { throwIfNoEntry: false })?.isFile() ||
			realpathSync(file) !== file
		)
			continue;

		remaining -= copy_checkpoint_file(
			file,
			join(fixture, path),
			remaining,
		);
	}
}

/**
 * Claim a new suite up front. Capture only the first failed round per
 * attempt, synchronously, before the next round can change the files.
 */
export function create_checkpoints(
	root: string,
	cases: readonly EvalCase[],
): CheckpointRecorder {
	cases.forEach(check_case);
	const destination = resolve(root);
	const parent = realpathSync(dirname(destination));
	const suite = join(parent, basename(destination));

	for (const item of cases) {
		if (
			inside(parent, realpathSync(dirname(item.dir))) ||
			(item.start.kind === 'fixture' &&
				inside(parent, realpathSync(item.start.dir)))
		)
			throw new Error(
				'Choose a checkpoint directory outside the source suite.',
			);
	}

	mkdirSync(suite, { mode: 0o700 });
	const seen = new Set<string>();
	// Replay the original task, not a skill prepended for this experiment.
	const originals = new Map(cases.map((item) => [item.name, item]));

	return (attempt, dir, round, session_id) => {
		const item = originals.get(attempt.name);

		if (!item) throw new Error('Unknown checkpoint case.');

		if (seen.has(session_id)) return;
		const failed = failed_tools(round);

		if (!failed.length) return;
		seen.add(session_id);

		check_text(session_id);
		const workspace = realpathSync(dir);

		if (
			lstatSync(dir).isSymbolicLink() ||
			realpathSync(suite) !== suite ||
			inside(suite, workspace)
		)
			throw new Error('Unsafe checkpoint workspace or destination.');

		const name = `checkpoint-${String(seen.size).padStart(4, '0')}`;
		const target = join(suite, name);
		mkdirSync(target);

		try {
			save_fixture(workspace, target, item);

			const body = {
				prompt: `Continue the task from the current files. Failed tools: ${failed.join(', ')}.\n\n${item.prompt}`,
				checks: item.checks,
				source_session_id: session_id,
			};

			writeFileSync(
				join(target, 'case.json'),
				JSON.stringify(body, null, '\t') + '\n',
				{ flag: 'wx' },
			);

			return name;
		} catch (error) {
			rmSync(target, { recursive: true, force: true });
			throw error;
		}
	};
}
