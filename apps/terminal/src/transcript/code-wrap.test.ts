import { Widget } from '@svarness/core';
import type { FileChange, WidgetSource } from '@svarness/domain';
import { MarkdownDocument } from '@svarness/markdown';
import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import TestHost from '../directives/test-host.svelte';
import { retry_frame_waits } from '../test/frames.ts';
import PinnedColumn from '../widgets/pinned-column.svelte';

const theme = themes[0];
const rgb = (hex: string) => RGBA.fromHex(hex).toInts();

const code = [
	'export function greet(name: string) {',
	'\t\tconst message = "hello there, " + name + " and welcome back";',
	'\treturn message;',
	'}',
].join('\n');

const source: WidgetSource = {
	name: 'file',
	description: 'A test file source.',
	args: {},
	start(_args, emit) {
		emit({
			status: 'ok',
			text: '',
			data: { path: 'greet.ts', lines: 4, text: code },
		});
	},
};

const widget = new Widget(
	1,
	source,
	{ path: 'src/a-rather-long-directory/greet.ts' },
	{},
);

widget.pinned = true;

widget.updated_at = Date.now() - 9000;

async function lines_of(ui: Awaited<ReturnType<typeof testRender>>) {
	await ui.renderOnce();

	return {
		rows: ui.captureCharFrame().split('\n'),
		spans: ui.captureSpans().lines.flatMap((line) => line.spans),
	};
}

test('a pinned file widget keeps one line per code line, with indentation, a compact header and highlighting', async () => {
	const ui = retry_frame_waits(
		await testRender(PinnedColumn, {
			width: 43,
			height: 16,
			props: {
				width: 42,
				widgets: [widget],
				theme,
				onclose: () => {},
			},
		}),
	);

	try {
		await ui.waitForFrame((s) => s.includes('return message'));
		const { rows, spans } = await lines_of(ui);
		const header = rows.findIndex((r) => r.includes('live'));

		// The header is one line: compact age, the long name ends in an ellipsis.
		expect(rows[header]).toMatch(/live · file .*… · 9s/);
		expect(rows[header + 1]).toContain('greet.ts · 4 lines');

		// Four code lines follow the title, none wrapped to column 0.
		const body = rows.slice(header + 2, header + 6);

		expect(body[0]).toContain('1 │ export function greet');
		expect(body[1]).toMatch(/2 │ {5}const message/);
		expect(body[1]).toContain('…');
		expect(body[2]).toMatch(/3 │ {3}return message;/);

		for (const row of body)
			expect(row.trimEnd().length).toBeLessThan(43);

		const keyword = spans.find((s) => s.text.trim() === 'export');

		expect(keyword?.fg.toInts()).toEqual(rgb(theme.syntax.keyword));
	} finally {
		await ui.dispose();
	}
});

test('a diff at 40 columns truncates long lines, keeps indentation and highlights code', async () => {
	const change: FileChange = {
		path: 'src/greet.ts',
		before: 'function a() {\n  return 1;\n}\n',
		after:
			'function a() {\n    const message = "a long replacement line that cannot fit";\n}\n',
		status: 'applied',
	};

	const ui = retry_frame_waits(
		await testRender(TestHost, {
			width: 40,
			height: 14,
			props: {
				node: MarkdownDocument.parse('::change(index=0)\n').root,
				theme,
				parts: {
					changes: () => [change],
					command: () => undefined,
					check: () => undefined,
					widget: () => undefined,
					view: () => undefined,
					diff_lines: () => 12,
					pin: () => {},
					owns: () => true,
				},
			},
		}),
	);

	try {
		await ui.waitForFrame((s) => s.includes('Edited'));
		const { rows, spans } = await lines_of(ui);
		const added = rows.find((r) => r.includes('+     const'));

		expect(added).toBeDefined();
		expect(added).toContain('…');
		// Nothing wrapped back to column 0.
		expect(rows.some((r) => /^\s*cannot|^\s*fit/.test(r))).toBe(
			false,
		);

		const keyword = spans.find((s) => s.text.trim() === 'const');

		expect(keyword?.fg.toInts()).toEqual(rgb(theme.syntax.keyword));

		const marker = spans.find((s) => s.text.trim() === '+');

		expect(marker?.fg.toInts()).toEqual(rgb(theme.success));
	} finally {
		await ui.dispose();
	}
});
