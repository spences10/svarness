import { case_name_pattern } from '@svarness/eval-case';
import {
	project_text,
	recommendation,
	type AdviceServices,
} from './eval-advice.ts';

const eval_guide = [
	'/eval save [name] · Save the latest turn that changed files as a case.',
	'/eval turns · List file-changing turns in this session.',
	'/eval recommend [case] · Compare models and check session history.',
	'/eval help · Choose a turn and add a check.',
].join('\n');

const save_help = [
	'/eval save [name] [--turn N] [-- command args…]',
	'/eval save fix --turn 2 -- node --test "login test.js"',
	'Use /eval turns for numbers. Without a name, the session title or prompt supplies one.',
	'After --, whitespace separates arguments outside single or double quotes. Adjacent parts join. No shell or escapes; quote literal backslashes.',
	'Saves the prompt and optional check in .svarness/evals/<name>/case.json without running the check. Keep secrets out.',
].join('\n');

function check_argv(text: string) {
	const argv: string[] = [];
	let quote = '';
	let word: string | undefined;

	for (const char of text) {
		if (char === '\0')
			throw new Error('Check arguments cannot contain NUL.');

		if (quote) {
			if (char === quote) quote = '';
			else word += char;
		} else if (char === '"' || char === "'") {
			quote = char;
			word ??= '';
		} else if (/\s/.test(char)) {
			if (word !== undefined) argv.push(word);
			word = undefined;
		} else if (char === '\\') {
			throw new Error(
				'Quote literal backslashes. /eval save does not use escapes.',
			);
		} else word = (word ?? '') + char;
	}

	if (quote) throw new Error('Unclosed quote in the check after --.');

	if (word !== undefined) argv.push(word);

	if (!argv[0]?.trim())
		throw new Error('Supply a check command after --.');

	return argv;
}

export type SaveCaseOptions = {
	name?: string;
	turn?: number;
	argv?: string[];
};

function save_options(args: string): SaveCaseOptions | undefined {
	const split = args.search(/\s--(?=\s|$)/);
	const head = split < 0 ? args : args.slice(0, split);
	const [sub, ...words] = head.trim().split(/\s+/);

	if (sub !== 'save') return;

	const name = words[0]?.startsWith('-') ? undefined : words.shift();

	if (words.length && words[0] !== '--turn') return;

	const number = Number(words[1]);

	if (
		words.length &&
		(words.length !== 2 ||
			!/^[1-9]\d*$/.test(words[1]) ||
			!Number.isSafeInteger(number))
	)
		throw new Error('Use --turn N with a number from /eval turns.');

	return {
		name,
		turn: words.length ? number : undefined,
		argv: split < 0 ? undefined : check_argv(args.slice(split + 3)),
	};
}

export type EvalCommandHost = AdviceServices & {
	turns(): string;
	save(options: SaveCaseOptions): Promise<string>;
};

export async function eval_command(
	args: string,
	host: EvalCommandHost,
) {
	if (!args)
		return `${await project_text(host)}\n\n${eval_guide}\nAsk “Which model should I try for this project?”`;

	const match = /^recommend(?:\s+(\S+))?$/.exec(args);

	if (match) {
		if (match[1] && !case_name_pattern.test(match[1]))
			return eval_guide;

		return recommendation(host, match[1]);
	}

	const command = args.trim();

	if (command === 'turns') return host.turns();

	if (command === 'help') return save_help;

	const options = save_options(command);

	return options ? host.save(options) : eval_guide;
}
