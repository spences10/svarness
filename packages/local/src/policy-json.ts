// A JSON parser that remembers where each value starts, so an error in a
// policy file can name its line. Plain JSON: no comments, no trailing
// commas.

export class JsonError extends Error {
	constructor(
		message: string,
		readonly line: number,
	) {
		super(message);
	}
}

export type Path = readonly unknown[];

export type Json =
	| string
	| number
	| boolean
	| null
	| Json[]
	| { [key: string]: Json };

const line_at = (text: string, offset: number) =>
	text.slice(0, offset).split('\n').length;

const literal =
	/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

const string_pattern =
	// eslint-disable-next-line no-control-regex
	/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;

// The parsed value, and the line a value at `path` starts on (its closest
// parent when nothing is at `path`).
export function parse_json(text: string) {
	let at = 0;
	const starts = new Map<string, number>();

	const fail = (message: string): never => {
		throw new JsonError(message, line_at(text, at));
	};

	const space = () => {
		while (/[ \t\n\r]/.test(text[at] ?? '')) at++;
	};

	const string = () => {
		string_pattern.lastIndex = at;
		const match = string_pattern.exec(text);

		if (!match) fail('Expected a string in double quotes.');
		at += match![0].length;

		return String(JSON.parse(match![0]));
	};

	// Each item, until `close`, separated by commas.
	const items = (close: string, item: (index: number) => void) => {
		at++;
		space();

		if (text[at] === close) return void at++;

		for (let index = 0; ; index++) {
			item(index);
			space();

			if (text[at] === close) return void at++;

			if (text[at] !== ',') fail(`Expected "," or "${close}".`);
			at++;
		}
	};

	function value(path: Path): Json {
		space();
		starts.set(JSON.stringify(path), at);

		if (text[at] === '{') {
			const object: { [key: string]: Json } = {};

			items('}', () => {
				space();
				const key = string();
				space();

				if (text[at] !== ':') fail('Expected ":" after a name.');
				at++;
				// defineProperty: a "__proto__" key stays a plain key.
				Object.defineProperty(object, key, {
					value: value([...path, key]),
					enumerable: true,
					writable: true,
					configurable: true,
				});
			});

			return object;
		}

		if (text[at] === '[') {
			const array: Json[] = [];
			items(']', (index) => array.push(value([...path, index])));

			return array;
		}

		if (text[at] === '"') return string();
		literal.lastIndex = at;
		const match = literal.exec(text);

		if (!match) fail('Expected a value.');
		at += match![0].length;

		return JSON.parse(match![0]);
	}

	const parsed = value([]);
	space();

	if (at < text.length) fail('Unexpected text after the end.');

	return { value: parsed, line: (path: Path) => line_of(path) };

	function line_of(path: Path) {
		for (let n = path.length; n >= 0; n--) {
			const start = starts.get(JSON.stringify(path.slice(0, n)));

			if (start !== undefined) return line_at(text, start);
		}

		return 1;
	}
}
