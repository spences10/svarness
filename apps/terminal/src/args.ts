import { resolve } from 'node:path';

export const usage = `Usage:
  bun run start                               chat using Pi login or OPENAI_API_KEY
  bun run start --demo                        offline chat and edit example
  bun run start [--workspace DIR] [FILE -- COMMAND [ARG...]]

Type / for commands. Chat can read or list workspace files and use codemode;
results may be sent to the model. /history resumes a saved conversation and
/theme changes the saved palette. Ask in chat to create a new file and review it.
For checked replacements of existing files, use /target FILE -- COMMAND [ARG...]. Use a trusted workspace and check.`;

type TargetSpec = { path: string; command: string[] };
type Launch =
	| { kind: 'demo' }
	| { kind: 'help' }
	| { kind: 'live'; cwd: string; target?: TargetSpec };

function target_from_args(args: string[]): TargetSpec {
	const [path, separator, ...command] = args;
	if (!path || separator !== '--' || !command[0])
		throw new Error(
			'Expected FILE -- COMMAND [ARG...]. Quote names containing spaces.',
		);
	return { path, command };
}

// Tokenize the in-chat /target arguments. Only quotes and backslash group
// characters; no evaluation, variable expansion, pipes, or shell execution.
export function parse_target(spec: string): TargetSpec {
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
		throw new Error('Unfinished quote or escape in /target.');
	if (started) args.push(word);
	return target_from_args(args);
}

export function parse_launch(args: string[], cwd: string): Launch {
	if (args.length === 1 && args[0] === '--demo')
		return { kind: 'demo' };
	if (args.length === 1 && ['--help', '-h'].includes(args[0]))
		return { kind: 'help' };
	if (args[0] === '--workspace') {
		if (!args[1]) throw new Error(usage);
		cwd = resolve(cwd, args[1]);
		args = args.slice(2);
	}
	return args.length
		? { kind: 'live', cwd, target: target_from_args(args) }
		: { kind: 'live', cwd };
}
