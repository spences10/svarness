// What a shell command line runs: each simple command with its
// arguments, across pipelines, separators, substitutions, heredocs and
// wrappers (`sudo`, `env`, `xargs`, `sh -c`, `find -exec`). A reading of
// intent for review, not a shell parser: aliases, functions and names
// built at run time are not seen. Ported from pi-confirm-destructive
// (../my-pi/packages/pi-confirm-destructive/src/destructive/shell.ts).
import { basename } from 'node:path';

type Token = { kind: 'word' | 'operator'; value: string };

// One command and its arguments, wrappers removed. `command` is the
// lower-case base name; for git, `args` start at the subcommand.
export type Invocation = { command: string; args: string[] };

const control_operators = new Set([
	';',
	'\n',
	'&',
	'&&',
	'|',
	'||',
	'(',
	')',
	'{',
	'}',
]);

const overwrite_operators = new Set(['>', '>|', '1>', '2>', '&>']);

const leading_keywords = new Set([
	'!',
	'do',
	'done',
	'elif',
	'else',
	'if',
	'then',
	'until',
	'while',
]);

const shells = new Set(['bash', 'dash', 'ksh', 'sh', 'zsh']);

// Wrappers that run the rest of the line, with the options that take a
// value (so the value is not read as the command).
const wrappers = new Map<string, readonly string[]>([
	[
		'sudo',
		[
			'-C',
			'-D',
			'-g',
			'-h',
			'-p',
			'-R',
			'-r',
			'-T',
			'-t',
			'-u',
			'--chdir',
			'--group',
			'--host',
			'--prompt',
			'--role',
			'--type',
			'--user',
		],
	],
	['env', ['-C', '-S', '-u', '--chdir', '--split-string', '--unset']],
	['command', []],
	['exec', []],
	['nohup', []],
	['time', ['-f', '-o']],
	['bunx', []],
	['npx', []],
	['pnpx', []],
	['nice', ['-n', '--adjustment']],
	[
		'ionice',
		[
			'-c',
			'-n',
			'-p',
			'-P',
			'-u',
			'--class',
			'--classdata',
			'--pid',
			'--pgid',
			'--uid',
		],
	],
	['stdbuf', ['-e', '-i', '-o', '--error', '--input', '--output']],
	['setsid', []],
	['busybox', []],
]);

const git_value_options = [
	'-C',
	'-c',
	'--config-env',
	'--exec-path',
	'--git-dir',
	'--namespace',
	'--work-tree',
];

const xargs_value_options = [
	'-a',
	'-d',
	'-E',
	'-I',
	'-L',
	'-n',
	'-P',
	'-s',
];

// Skips quoted text and backslash escapes; calls `visit` for each
// unquoted character. `visit` returns how far to jump, if anywhere.
function each_unquoted(
	text: string,
	visit: (index: number) => number | void,
) {
	let single = false;
	let double = false;

	for (let i = 0; i < text.length; i++) {
		const c = text[i];

		if (c === '\\') i++;
		else if (c === "'" && !double) single = !single;
		else if (c === '"' && !single) double = !double;
		else if (!single && !double) i = visit(i) ?? i;
	}
}

type Heredoc = { word: string; strip_tabs: boolean };

// The delimiter word after `<<` or `<<-`, quotes removed.
function heredoc_word(line: string, start: number) {
	let i = start;
	let word = '';
	let quote = '';

	while (/\s/.test(line[i] ?? '')) i++;

	for (; i < line.length; i++) {
		const c = line[i];

		if (quote) {
			if (c === quote) quote = '';
			else word += c;
		} else if (c === "'" || c === '"') quote = c;
		else if (c === '\\') word += line[++i] ?? '';
		else if (/\s/.test(c) || ';&|()<>'.includes(c)) break;
		else word += c;
	}

	return word;
}

function heredocs(line: string) {
	const found: Heredoc[] = [];

	each_unquoted(line, (i) => {
		if (line[i] === '#' && (i === 0 || /\s/.test(line[i - 1])))
			return line.length;

		if (line[i] !== '<' || line[i + 1] !== '<' || line[i + 2] === '<')
			return;
		const strip_tabs = line[i + 2] === '-';
		const word = heredoc_word(line, i + (strip_tabs ? 3 : 2));

		if (word) found.push({ word, strip_tabs });

		return i + 1;
	});

	return found;
}

// Heredoc bodies are data, not commands.
function strip_heredoc_bodies(command: string) {
	const pending: Heredoc[] = [];

	return command
		.split(/\r?\n/)
		.map((line) => {
			const open = pending[0];

			if (open) {
				const end = open.strip_tabs ? line.replace(/^\t+/, '') : line;

				if (end === open.word) pending.shift();

				return '';
			}

			pending.push(...heredocs(line));

			return line;
		})
		.join('\n');
}

// The operator starting at `i`, two characters when they pair.
function operator_at(command: string, i: number) {
	const pair = command.slice(i, i + 2);

	if (pair === '&>' && command[i + 2] === '>') return '&>>';

	return ['&&', '&>', '||', '>>', '>|', '<<'].includes(pair)
		? pair
		: command[i];
}

function tokenize(command: string): Token[] {
	const tokens: Token[] = [];
	let word = '';

	const flush = () => {
		if (word) tokens.push({ kind: 'word', value: word });
		word = '';
	};

	for (let i = 0; i < command.length; i++) {
		const c = command[i];

		if (c === "'" || c === '"') {
			for (i++; i < command.length && command[i] !== c; i++) {
				if (
					c === '"' &&
					command[i] === '\\' &&
					i + 1 < command.length
				)
					i++;
				word += command[i];
			}
		} else if (c === '\\' && i + 1 < command.length) {
			word += command[++i];
		} else if (c === '\n' || c === '\r') {
			flush();

			if (tokens.at(-1)?.value !== '\n')
				tokens.push({ kind: 'operator', value: '\n' });
		} else if (/\s/.test(c)) {
			flush();
		} else if (';&|(){}<>'.includes(c)) {
			flush();
			let value = operator_at(command, i);
			i += value.length - 1;
			const previous = tokens.at(-1);

			// `2>` is one operator, not the word 2 and `>`.
			if (
				value === '>' &&
				previous?.kind === 'word' &&
				/^[012]$/.test(previous.value)
			) {
				value = `${previous.value}>`;
				tokens.pop();
			}

			tokens.push({ kind: 'operator', value });
		} else {
			word += c;
		}
	}

	flush();

	return tokens;
}

const assignment = (word: string) =>
	/^[A-Za-z_][A-Za-z0-9_]*=/.test(word);

// The index after the options starting at `start`.
function skip_options(
	words: readonly string[],
	start: number,
	with_values: readonly string[] = [],
) {
	let i = start;

	while (i < words.length) {
		const word = words[i];

		if (word === '--') return i + 1;

		if (!word.startsWith('-') || word === '-') return i;
		i += with_values.includes(word) ? 2 : 1;
	}

	return i;
}

// The command a word list runs, after keywords, assignments and wrappers.
function unwrap(words: readonly string[]): Invocation | undefined {
	let i = 0;

	while (
		i < words.length &&
		(leading_keywords.has(words[i].toLowerCase()) ||
			assignment(words[i]))
	)
		i++;

	for (;;) {
		while (i < words.length && assignment(words[i])) i++;
		const command = basename(words[i] ?? '').toLowerCase();

		if (!command) return undefined;
		const values = wrappers.get(command);

		if (values) {
			i = skip_options(words, i + 1, values);
			continue;
		}

		if (command === 'pnpm' && words[i + 1] === 'exec') {
			i = skip_options(words, i + 2);
			continue;
		}

		const args = words.slice(i + 1);

		if (command === 'git')
			return {
				command,
				args: args.slice(skip_options(args, 0, git_value_options)),
			};

		return { command, args };
	}
}

// What `-exec ... ;` and `-execdir ... +` in a find run.
function find_exec(args: readonly string[]) {
	const nested: Invocation[] = [];

	for (let i = 0; i < args.length; i++) {
		if (args[i] !== '-exec' && args[i] !== '-execdir') continue;
		let end = i + 1;

		while (
			end < args.length &&
			args[end] !== ';' &&
			args[end] !== '+'
		)
			end++;
		const inner = unwrap(args.slice(i + 1, end));

		if (inner) nested.push(...expand(inner));
		i = end;
	}

	return nested;
}

// The invocation plus what it runs in turn.
function expand(invocation: Invocation): Invocation[] {
	const { command, args } = invocation;
	const found = [invocation];

	if (shells.has(command)) {
		const flag = args.findIndex(
			(arg) => arg === '--command' || /^-[^-]*c/.test(arg),
		);

		if (flag !== -1 && args[flag + 1])
			found.push(...shell_invocations(args[flag + 1]));
	}

	if (command === 'eval' && args.length)
		found.push(...shell_invocations(args.join(' ')));

	if (command === 'xargs') {
		let i = skip_options(args, 0, xargs_value_options);

		while (i < args.length && assignment(args[i])) i++;
		const inner = unwrap(args.slice(i));

		if (inner) found.push(...expand(inner));
	}

	if (command === 'find') found.push(...find_exec(args));

	return found;
}

// The end of `$(...)` starting at `start` (after the paren), or -1.
function substitution_end(command: string, start: number) {
	let depth = 1;
	let end = -1;

	each_unquoted(command.slice(start), (i) => {
		const c = command[start + i];

		if (c === '(') depth++;

		if (c === ')' && --depth === 0) {
			end = start + i;

			return command.length;
		}
	});

	return end;
}

// The text of each `$(...)` and backtick substitution.
function substitutions(command: string) {
	const found: string[] = [];
	let single = false;
	let double = false;

	for (let i = 0; i < command.length; i++) {
		const c = command[i];

		if (c === '\\') i++;
		else if (c === "'" && !double) single = !single;
		else if (c === '"' && !single) double = !double;
		else if (single) continue;
		else if (c === '`') {
			let end = i + 1;

			while (end < command.length && command[end] !== '`')
				end += command[end] === '\\' ? 2 : 1;

			if (end < command.length) {
				found.push(command.slice(i + 1, end));
				i = end;
			}
		} else if (c === '$' && command[i + 1] === '(') {
			const end = substitution_end(command, i + 2);

			if (end !== -1) {
				found.push(command.slice(i + 2, end));
				i = end;
			}
		}
	}

	return found;
}

// Every command the line may run, in order of appearance.
export function shell_invocations(command: string): Invocation[] {
	const text = strip_heredoc_bodies(command);
	const found: Invocation[] = [];
	let words: string[] = [];

	const flush = () => {
		const invocation = unwrap(words);

		if (invocation) found.push(...expand(invocation));
		words = [];
	};

	for (const token of tokenize(text)) {
		if (token.kind === 'word') words.push(token.value);
		else if (control_operators.has(token.value)) flush();
	}

	flush();

	for (const inner of substitutions(text))
		found.push(...shell_invocations(inner));

	return found;
}

// Files a `>`, `>|`, `2>` or `&>` redirect replaces. `>>` appends, so it
// is not one.
export function overwrite_targets(command: string) {
	const tokens = tokenize(strip_heredoc_bodies(command));

	return tokens.flatMap((token, i) => {
		const next = tokens[i + 1];

		return token.kind === 'operator' &&
			overwrite_operators.has(token.value) &&
			next?.kind === 'word'
			? [next.value]
			: [];
	});
}
