import * as ts from 'typescript/ast';
import type { BoundaryIssue } from './files.ts';
import { tokens_of } from './source.ts';

const minimum_tokens = 50;

export type TestWindow = {
	key: string;
	file: string;
	line: number;
	span: { start: number; end: number };
};

export function test_windows(
	file: string,
	parsed: ts.SourceFile,
): TestWindow[] {
	const windows: TestWindow[] = [];

	function scan(block: ts.Block) {
		const statements = block.statements.map((s) => tokens_of(s));

		for (const [i, first] of block.statements.entries()) {
			let count = 0;
			let j = i;

			while (count < minimum_tokens && j < statements.length)
				count += statements[j++].length;

			if (count < minimum_tokens) break;

			const start = first.getStart(parsed);
			const signature = JSON.stringify(statements.slice(i, j));
			windows.push({
				key: signature,
				file,
				line: parsed.getLineAndCharacterOfPosition(start).line + 1,
				span: { start, end: block.statements[j - 1].end },
			});
		}
	}

	function visit(node: ts.Node) {
		if (ts.isBlock(node)) scan(node);
		node.forEachChild(visit);
	}

	visit(parsed);

	return windows;
}

function source_order(a: TestWindow, b: TestWindow) {
	if (a.file === b.file) return a.span.start - b.span.start;

	return a.file < b.file ? -1 : 1;
}

export function test_copy_issues(
	windows: TestWindow[],
): BoundaryIssue[] {
	const groups = new Map<string, TestWindow[]>();
	const accepted: TestWindow[] = [];

	for (const window of [...windows].sort(source_order)) {
		const copies = groups.get(window.key) ?? [];
		const last = copies.at(-1);

		if (
			last?.file === window.file &&
			last.span.end > window.span.start
		)
			continue;
		copies.push(window);
		groups.set(window.key, copies);
		accepted.push(window);
	}

	const ends = new Map<string, number>();

	return accepted.flatMap((window) => {
		const copies = groups.get(window.key)!;

		if (copies.length < 2) return [];
		const end = ends.get(window.file) ?? 0;
		ends.set(window.file, Math.max(end, window.span.end));

		if (window.span.start < end) return [];
		const other = copies[0] === window ? copies[1] : copies[0];

		return [
			{
				file: window.file,
				line: window.line,
				message: `Test code repeated at ${other.file}:${other.line}. Share the steps or parameterise the cases; keep distinct assertions.`,
			},
		];
	});
}
