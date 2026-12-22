import { expect, test, vi } from 'vite-plus/test';
import type {
	ExtensionContext,
	ExtensionReplyAction,
	HarnessApi,
	ViewContext,
} from 'svarness';
import register from '../src/extension.ts';
import { diff_rows, fenced_diffs } from '../src/diff.ts';

function text_of(node: unknown): string {
	if (!node || typeof node !== 'object') return '';
	const value = node as {
		content?: unknown;
		children?: readonly unknown[];
	};
	return [
		typeof value.content === 'string' ? value.content : '',
		...(value.children ?? []).map(text_of),
	].join('\n');
}

function setup() {
	let action: ExtensionReplyAction | undefined;
	register({
		register_reply_action(value: ExtensionReplyAction) {
			action = value;
		},
	} as HarnessApi);
	return action!;
}

const seven = Array.from({ length: 7 }, (_, i) => ({
	path: `src/file-${i + 1}.ts`,
	before: `const value = ${i};\n`,
	after: `const value = ${i + 1};\n`,
	status: 'applied' as const,
}));

test('uses recorded snapshots, renders both diff directions, and navigates seven files', () => {
	const action = setup();
	expect(action.visible({ text: 'none' })).toBe(false);
	expect(action.visible({ text: 'reply', changes: seven })).toBe(
		true,
	);

	const side_view = vi.fn();
	action.run({ text: 'reply', changes: seven }, {
		signal: new AbortController().signal,
		ui: { side_view },
	} as unknown as ExtensionContext);
	const view = side_view.mock.calls[0][0];
	const refresh = vi.fn();
	const context: ViewContext = {
		width: 90,
		height: 30,
		focused: 'diff-scroll',
		signal: new AbortController().signal,
		refresh,
		focus: vi.fn(),
		close: vi.fn(),
	};

	const first = view.render(context);
	expect(text_of(first)).toContain('src/file-1.ts  •  1 of 7');
	expect(text_of(first)).toContain(' - const value = 0;');
	expect(text_of(first)).toContain(' + const value = 1;');

	view.on_key(
		{
			name: 'tab',
			ctrl: false,
			meta: false,
			shift: false,
			kind: 'press',
		},
		context,
	);
	expect(text_of(view.render(context))).toContain(
		'src/file-2.ts  •  2 of 7',
	);
	view.on_key(
		{
			name: 'tab',
			ctrl: false,
			meta: false,
			shift: true,
			kind: 'press',
		},
		context,
	);
	expect(text_of(view.render(context))).toContain(
		'src/file-1.ts  •  1 of 7',
	);
	expect(refresh).toHaveBeenCalledTimes(2);
});

test('keeps omitted history and failed edits honest', () => {
	const rows = diff_rows({
		path: 'missing.ts',
		before: null,
		after: '',
		status: 'failed',
		error: 'write failed',
		omitted: true,
	});
	expect(rows[0].text).toContain('omitted from history');

	const action = setup();
	const side_view = vi.fn();
	action.run(
		{
			text: 'reply',
			changes: [
				{
					path: 'missing.ts',
					before: null,
					after: '',
					status: 'failed',
					error: 'write failed',
					omitted: true,
				},
			],
		},
		{
			signal: new AbortController().signal,
			ui: { side_view },
		} as unknown as ExtensionContext,
	);
	const text = text_of(
		side_view.mock.calls[0][0].render({
			width: 60,
			height: 20,
			focused: 'diff-scroll',
			signal: new AbortController().signal,
			refresh: vi.fn(),
			focus: vi.fn(),
			close: vi.fn(),
		}),
	);
	expect(text).toContain('omitted from history');
	expect(text).toContain('write failed');
});

test('recognizes actual multi-file fenced unified diffs', () => {
	const files = fenced_diffs(
		`before\n\n\`\`\`diff\n--- a/one.ts\n+++ b/one.ts\n@@ -1 +1 @@\n-old\n+new\n--- /dev/null\n+++ b/two.ts\n@@ -0,0 +1 @@\n+new file\n\`\`\``,
	);
	expect(files.map((file) => file.path)).toEqual([
		'one.ts',
		'two.ts',
	]);
	expect(files[0].lines.join('\n')).toContain('+new');
});
