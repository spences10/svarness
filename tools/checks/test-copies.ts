import { hash } from 'node:crypto';
import ts from 'typescript6';
import type { DriftFinding } from './drift.ts';
import { script_regions, type ScriptRegion } from './source.ts';

const minimum_tokens = 50;

export type TestWindow = {
	key: string;
	file: string;
	line: number;
	span: { start: number; end: number };
};

// Use parser tokens: whitespace inside a fixture or regex is significant.
function statement_tokens(
	statement: ts.Statement,
	source: ts.SourceFile,
) {
	const tokens: string[] = [];

	function visit(node: ts.Node) {
		if (ts.isJSDoc(node)) return;

		if (ts.isToken(node)) tokens.push(node.getText(source));
		else for (const child of node.getChildren(source)) visit(child);
	}

	visit(statement);

	return tokens;
}

// The shortest run of complete sibling statements reaching the threshold
// at each start. Don't join the end of one test to the next, or scan imports.
export function test_windows(
	file: string,
	text: string,
): TestWindow[] {
	const [region] = script_regions(file, text);

	return statement_windows(file, text, region);
}

export function statement_windows(
	file: string,
	text: string,
	{ parsed, start: offset }: ScriptRegion,
) {
	const windows: TestWindow[] = [];
	const first_line = text.slice(0, offset).split('\n').length;

	function scan(block: ts.Block) {
		const statements = block.statements.map((s) =>
			statement_tokens(s, parsed),
		);

		for (const [i, first] of block.statements.entries()) {
			let count = 0;
			let j = i;

			while (count < minimum_tokens && j < statements.length)
				count += statements[j++].length;

			if (count < minimum_tokens) break;

			const start = first.getStart(parsed);
			const signature = JSON.stringify(statements.slice(i, j));
			windows.push({
				key: hash('sha256', signature).slice(0, 20),
				file,
				line:
					parsed.getLineAndCharacterOfPosition(start).line +
					first_line,
				span: {
					start: offset + start,
					end: offset + block.statements[j - 1].end,
				},
			});
		}
	}

	function visit(node: ts.Node) {
		if (ts.isBlock(node)) scan(node);
		ts.forEachChild(node, visit);
	}

	visit(parsed);

	return windows;
}

function source_order(a: TestWindow, b: TestWindow) {
	if (a.file === b.file) return a.span.start - b.span.start;

	return a.file < b.file ? -1 : 1;
}

export function test_copy_findings(
	windows: TestWindow[],
): DriftFinding[] {
	const groups = new Map<string, TestWindow[]>();
	const accepted: TestWindow[] = [];

	for (const window of [...windows].sort(source_order)) {
		const copies = groups.get(window.key) ?? [];
		const last = copies.at(-1);

		// A run of repeated steps must not match an overlapping part of itself.
		if (
			last?.file === window.file &&
			last.span.end > window.span.start
		)
			continue;
		copies.push(window);
		groups.set(window.key, copies);
		accepted.push(window);
	}

	// Preserve source order so overlapping matches can share a diagnostic.
	return accepted.flatMap((window) => {
		const copies = groups.get(window.key)!;

		if (copies.length < 2) return [];
		const other = copies[0] === window ? copies[1] : copies[0];

		return [
			{
				...window,
				check: 'test_copies' as const,
				message: `Test code repeated at ${other.file}:${other.line}. Share the steps or parameterise the cases; keep distinct assertions.`,
			},
		];
	});
}
