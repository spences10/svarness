import type { Failure } from './types.ts';

/** Show only the guest location. Worker paths and host stack frames do not help the script author. */
export function format_error(error: Failure, code: string): string {
	const frame = /\bcodemode\.js:(\d+)(?::(\d+))?/.exec(
		error.stack ?? '',
	);

	const line = error.line ?? Number(frame?.[1]);
	const column = error.column ?? Number(frame?.[2]);

	const label =
		error.name && error.name !== 'Error' ? `${error.name}: ` : '';

	const summary = `Codemode ${error.kind}: ${label}${error.message}`;

	if (
		error.kind !== 'script' ||
		!Number.isSafeInteger(line) ||
		line < 1
	)
		return summary;
	const source = code.split(/\r\n?|\n|\u2028|\u2029/)[line - 1];

	if (source === undefined) return summary;
	const prefix = `${line} | `;

	if (
		!Number.isSafeInteger(column) ||
		column < 1 ||
		column > source.length + 1
	)
		return `${summary} (line ${line})\n${prefix}${source}`;
	const indent = source.slice(0, column - 1).replace(/[^\t]/g, ' ');

	return `${summary} (line ${line}, column ${column})\n${prefix}${source}\n${' '.repeat(prefix.length)}${indent}^`;
}
