import { command_failed } from '@svarness/core';
import { max_output_chars, type CommandRun } from '@svarness/domain';
import { code_lines, path_language } from '../code-lines.ts';
import type { Segment } from '../highlight.ts';

export type SourceOutput = {
	language: string;
	numbered: boolean;
};

export type SourceRow = { gutter: string; segments: Segment[] };

const unsafe = /[|;&<>$`\\(){}*?[\]~!#\n\r]/;

const sed_range = /^(\d+|\$)(,(\d+|\$))?p$/;

const word = /'([^']*)'|"([^"]*)"|[^\s'"]+/g;

function words(command: string): string[] | undefined {
	if (unsafe.test(command)) return undefined;

	if (command.replace(word, '').trim() !== '') return undefined;

	return [...command.matchAll(word)].map((m) => m[1] ?? m[2] ?? m[0]);
}

function shown_file(args: string[]): string | undefined {
	const [name, ...rest] = args;
	const files: string[] = [];

	if (name === 'cat') {
		for (const arg of rest) {
			if (/^-[nbs]+$/.test(arg)) continue;

			if (arg.startsWith('-')) return undefined;
			files.push(arg);
		}
	} else if (name === 'head' || name === 'tail') {
		for (let i = 0; i < rest.length; i++) {
			const arg = rest[i];

			if (arg === '-n') {
				if (!/^\d+$/.test(rest[++i] ?? '')) return undefined;
			} else if (/^-(n)?\d+$/.test(arg)) continue;
			else if (arg.startsWith('-')) return undefined;
			else files.push(arg);
		}
	} else if (name === 'sed') {
		if (rest[0] !== '-n' || !sed_range.test(rest[1] ?? ''))
			return undefined;
		files.push(...rest.slice(2));
	} else return undefined;

	return files.length === 1 ? files[0] : undefined;
}

const numbered_line = /^ *\d+\t/;

export function source_output(
	run: Pick<
		CommandRun,
		'command' | 'tool' | 'status' | 'exit_code' | 'output'
	>,
): SourceOutput | undefined {
	if (command_failed(run)) return undefined;

	if (run.tool) {
		try {
			JSON.parse(run.output);

			return { language: 'json', numbered: false };
		} catch {
			return undefined;
		}
	}

	if (!run.output || run.output.length >= max_output_chars)
		return undefined;

	if (run.output.includes('\0')) return undefined;
	const args = words(run.command);
	const file = args && shown_file(args);
	const language = file ? path_language(file) : undefined;

	if (!language) return undefined;
	const lines = run.output.replace(/\n$/, '').split('\n');
	const numbered = lines.every((l) => numbered_line.test(l));

	if (!numbered && lines.some((l) => numbered_line.test(l)))
		return undefined;

	return { language, numbered };
}

export function source_rows(
	output: string,
	source: SourceOutput,
): SourceRow[] {
	const lines = output.replace(/\n$/, '').split('\n');

	const gutters = lines.map((l) =>
		source.numbered ? l.slice(0, l.indexOf('\t') + 1) : '',
	);

	const code = lines.map((l, i) => l.slice(gutters[i].length));

	return code_lines(code.join('\n'), source.language).map(
		(segments, i) => ({
			gutter: (gutters[i] ?? '').replace('\t', '  '),
			segments,
		}),
	);
}
