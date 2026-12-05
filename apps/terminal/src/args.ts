import { resolve } from 'node:path';

export const usage = `Usage:
  bun run start [--workspace DIR] [--ask] [-- CHECK [ARG...]]
  bun run start --demo                 offline scripted chat

The assistant reads and edits files in the workspace. Edits apply immediately
and show as diffs; --ask (or Shift+Tab, /mode) reviews each one first.
A check command, if given (or set with /check), runs after each turn that
changed files. Use a trusted workspace and check command.`;

type Launch =
	| { kind: 'demo' }
	| { kind: 'help' }
	| { kind: 'live'; cwd: string; ask: boolean; check?: string[] };

// Tokenize /check arguments. Only quotes and backslash group characters; no
// evaluation, variable expansion, pipes, or shell execution.
export function parse_argv(spec: string): string[] {
	const args: string[] = [];
	let word = '',
		quote = '',
		escaped = false,
		started = false;
	for (const char of spec) {
		if (escaped) {
			word += char;
			escaped = false;
		} else if (char === '\\' && quote !== "'") {
			escaped = true;
			started = true;
		} else if (quote) {
			if (char === quote) quote = '';
			else word += char;
		} else if (char === '"' || char === "'") {
			quote = char;
			started = true;
		} else if (/\s/.test(char)) {
			if (started) args.push(word);
			word = '';
			started = false;
		} else {
			word += char;
			started = true;
		}
	}
	if (escaped || quote)
		throw new Error('Unfinished quote or escape.');
	if (started) args.push(word);
	return args;
}

export function parse_launch(args: string[], cwd: string): Launch {
	if (args.length === 1 && args[0] === '--demo')
		return { kind: 'demo' };
	if (args.length === 1 && ['--help', '-h'].includes(args[0]))
		return { kind: 'help' };
	let ask = false;
	let check: string[] | undefined;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === '--workspace' && args[i + 1])
			cwd = resolve(cwd, args[++i]);
		else if (arg === '--ask') ask = true;
		else if (arg === '--' && args[i + 1]) {
			check = args.slice(i + 1);
			break;
		} else throw new Error(usage);
	}
	return { kind: 'live', cwd, ask, check };
}
