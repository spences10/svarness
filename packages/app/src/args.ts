import { resolve } from 'node:path';

export const usage = `Usage:
  svarness [--workspace DIR] [--approve | --no-approve]
           [-e FILE]... [-- CHECK [ARG...]]
  svarness --demo                 offline guided tour
  svarness eval run|compare ...   measure models on your project's eval
                                  cases (svarness eval --help)

The assistant reads and edits files and runs commands in the workspace.
Edits apply immediately and show as diffs; /undo reverts a turn's edits.
A check command, if given (or set with /check), runs after each turn that
changed files. Use a trusted workspace and check command.
--approve or --no-approve trusts the workspace, or not, for this run only:
a trusted folder's .svarness/mcp.json may add MCP servers (/trust).
-e FILE loads an extension file of your own for this run (/extensions).`;

type Launch =
	| { kind: 'demo' }
	| { kind: 'help' }
	| { kind: 'smoke' }
	// `svarness eval ...`: no UI; the arguments after `eval`.
	| { kind: 'eval'; args: string[] }
	| {
			kind: 'live';
			cwd: string;
			// Project trust for this run, from --approve or --no-approve.
			approve?: boolean;
			// Extension files named with -e, loaded for this run.
			extensions: string[];
			check?: string[];
	  };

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
	if (args[0] === 'eval')
		return { kind: 'eval', args: args.slice(1) };

	let demo = false;
	let check: string[] | undefined;
	let approve: boolean | undefined;
	const extensions: string[] = [];

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];

		if (arg === '--help' || arg === '-h') return { kind: 'help' };

		// Hidden, not in usage: runs part of the tour without a terminal to
		// check an installed package (see smoke.ts).
		if (arg === '--smoke') return { kind: 'smoke' };

		if (arg === '--demo') demo = true;
		else if (arg === '--workspace' && args[i + 1])
			cwd = resolve(cwd, args[++i]);
		else if ((arg === '-e' || arg === '--extension') && args[i + 1])
			extensions.push(args[++i]);
		else if (arg === '--approve' || arg === '--no-approve') {
			const value = arg === '--approve';

			if (approve === !value) throw new Error(usage);
			approve = value;
		} else if (arg === '--' && args[i + 1]) {
			check = args.slice(i + 1);
			break;
		} else throw new Error(usage);
	}

	return demo
		? { kind: 'demo' }
		: { kind: 'live', cwd, approve, check, extensions };
}
