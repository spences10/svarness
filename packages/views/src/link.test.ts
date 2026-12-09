import { expect, test } from 'vite-plus/test';
import { link_view } from './link.ts';

const available = ['svelte/internal/client', 'a', 'b', 'side'];

test('each import becomes a lookup in the host modules table', () => {
	const code = [
		"import 'side';",
		"import * as $ from 'svelte/internal/client';",
		"import A from 'a';",
		"import { x, y as z } from 'b';",
		'',
		'export default function View() {}',
	].join('\n');

	const linked = link_view(code, available);
	expect(linked).toContain(
		'const $ = __modules["svelte/internal/client"];',
	);
	expect(linked).toContain('const A = __modules["a"].default;');
	expect(linked).toContain('const { x, y: z } = __modules["b"];');
	expect(linked).not.toMatch(/^import /m);
	expect(linked).toContain('export default function View() {}');
});

test('an import the host does not offer, or one after the code starts, is refused', () => {
	expect(() =>
		link_view("import fs from 'node:fs';\n", available),
	).toThrow('cannot import node:fs');
	expect(() =>
		link_view("const a = 1;\nimport('node:fs');\n", available),
	).toThrow('cannot import node:fs');
});
