import { existsSync } from 'node:fs';
import type {
	ExtensionCaptureResult,
	ExtensionCaptureToken,
	ExtensionSlashCommand,
} from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import workflows, { eval_command } from './extension.ts';

const host = { case_name_pattern: '^[a-z-]+$' };
const signal = new AbortController().signal;
const register_command =
	vi.fn<(command: ExtensionSlashCommand) => void>();
workflows({
	register_command,
	register_tool: vi.fn(),
	replay: {
		...host,
		actions: ['inspect', 'capture', 'verify', 'preview', 'run'],
		bind: vi.fn(),
	},
});
const capture = register_command.mock.calls[0][0].capture!;
const tokens = (...words: string[]) =>
	words.map((raw) => ({ raw, value: raw }));

const saved: ExtensionCaptureResult = {
	name: 'fix',
	dir: '.svarness/evals/fix',
	turn: 2,
	commit: '123456789abcdef',
	files: 1,
	patch: true,
	commands: 0,
	compacted: false,
	images: 0,
	excluded: 0,
	untracked: [],
	outside: [],
	check: false,
};

test('save selects the original name, turn and check without supplying replacements', () => {
	expect(capture.action).toBe('save');
	expect(capture.parse([])).toEqual({});
	expect(capture.parse(tokens('fix'))).toEqual({ name_index: 0 });
	expect(capture.parse(tokens('--turn', '2'))).toEqual({
		turn_index: 1,
	});
	expect(
		capture.parse(tokens('fix', '--turn', '2', '--', 'node')),
	).toEqual({
		name_index: 0,
		turn_index: 2,
		argv_index: 4,
	});
	expect(capture.parse(tokens('two', 'words'))).toBeUndefined();
	expect(capture.parse(tokens('--unknown'))).toBeUndefined();
});

test('the entire quote-joined check stays in argv, not selectors, output or execution', async () => {
	const marker = `ran-${crypto.randomUUID()}`;
	const script = `require("node:fs").writeFileSync("${marker}", "private")`;
	const input: ExtensionCaptureToken[] = [
		...tokens('--', 'node', '-e'),
		{ raw: `'${script}'`, value: script },
		...tokens('--', '--turn', '2'),
		{ raw: '--flag="a  b"', value: '--flag=a  b' },
		{ raw: "''", value: '' },
		{ raw: "'$HOME; *'", value: '$HOME; *' },
		{ raw: "'a\\b'", value: 'a\\b' },
	];
	const request = capture.parse(input);
	expect(request).toEqual({ argv_index: 1 });
	expect(
		input.slice(request!.argv_index).map(({ value }) => value),
	).toEqual([
		'node',
		'-e',
		script,
		'--',
		'--turn',
		'2',
		'--flag=a  b',
		'',
		'$HOME; *',
		'a\\b',
	]);
	const replay = {
		turns: vi.fn(),
		save_requested_case: vi.fn(async () => ({
			...saved,
			check: true,
		})),
	};
	const args = 'save ' + input.map(({ raw }) => raw).join(' ');
	const text = JSON.stringify(
		await eval_command(args, { signal, replay }, host),
	);
	expect(
		replay.save_requested_case,
	).toHaveBeenCalledExactlyOnceWith();
	expect(text).toContain(
		'Check saved, not run. Verify it: svarness eval verify --case fix',
	);
	expect(text).not.toContain('private');
	expect(existsSync(marker)).toBe(false);
	expect(text).not.toContain('Add a check');
});

test('malformed names, selectors and checks never select a default save', () => {
	for (const input of [
		tokens('../other'),
		[{ raw: '"fix"', value: 'fix' }],
		tokens('--turn'),
		tokens('--turn', '0'),
		tokens('--turn', '2.0'),
		tokens('--turn', '9007199254740992'),
		tokens('--turn', '2', '--turn', '2'),
		[...tokens('--turn'), { raw: '"2"', value: '2' }],
		tokens('--'),
		[...tokens('--'), { raw: '""', value: '' }, ...tokens('test')],
		tokens('--', 'node', 'a\0b'),
	])
		expect(() => capture.parse(input)).toThrow();
});

test('masked previews keep original turn numbers; unavailable turns never retry as latest', async () => {
	const replay = {
		turns: () => [{ turn: 2, preview: 'Fix [hidden] now' }],
		save_requested_case: vi.fn(async () => {
			throw new Error('No recorded edits');
		}),
	};
	const run = (args: string) =>
		eval_command(args, { signal, replay }, host);
	expect(await run('turns')).toMatchObject({
		title: 'File changes by user turn',
		sections: [{ rows: [{ label: '2', value: 'Fix [hidden] now' }] }],
		actions: [{ command: '/eval save [name] --turn N' }],
	});
	await run('other');
	expect(replay.save_requested_case).not.toHaveBeenCalled();
	for (const number of ['1', '3']) {
		expect(capture.parse(tokens('--turn', number))).toEqual({
			turn_index: 1,
		});
		await expect(run(`save --turn ${number}`)).rejects.toThrow(
			'No recorded edits',
		);
	}
	expect(replay.save_requested_case).toHaveBeenCalledTimes(2);
});

test('save shows reconstruction warnings and next steps from host facts', async () => {
	const replay = {
		turns: () => [],
		save_requested_case: async () => ({
			...saved,
			commands: 1,
			compacted: true,
			images: 1,
			excluded: 2,
			untracked: ['note.txt'],
			outside: ['[hidden]'],
		}),
	};
	const run = (args: string) =>
		eval_command(args, { signal, replay }, host);
	expect((await run('turns')).sections[0].text).toContain(
		'No turn has changed files',
	);
	const report = await run('save');
	expect(report.title).toBe('Saved eval case fix');
	expect(report.summary).toBe(
		'.svarness/evals/fix/ · turn 2, base 12345678, start.patch with 1 file',
	);
	const text = JSON.stringify(report);
	for (const fact of [
		'current HEAD',
		'1 shell command',
		'compaction summaries',
		'attached images',
		'ignored',
		'note.txt',
		'outside the repository: [hidden]',
		'Add a check',
		'svarness eval run --case fix --model',
	])
		expect(text).toContain(fact);
});
