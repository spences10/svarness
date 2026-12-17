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

export function save_options(
	args: string,
): SaveCaseOptions | undefined {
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
