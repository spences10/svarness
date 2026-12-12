import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { parse_source } from './source.ts';

const collect_imports = (file: string, text: string) =>
	parse_source(file, text).imports;

test('collects imports, re-exports, import types, dynamic imports, and require', () => {
	const imports = collect_imports(
		'example.ts',
		[
			"import type { Request } from '@svarness/domain';",
			"export { check } from '@svarness/rules';",
			"const core = import('@svarness/core');",
			"type Core = import('@svarness/core');",
			"const rules = require('@svarness/rules');",
			"// import '@svarness/not-an-import';",
			'const text = "import anything from a string";',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@svarness/domain', line: 1 },
		{ specifier: '@svarness/rules', line: 2 },
		{ specifier: '@svarness/core', line: 3 },
		{ specifier: '@svarness/core', line: 4 },
		{ specifier: '@svarness/rules', line: 5 },
	]);
});

test('uses the Svelte parser for both script blocks and preserves line numbers', () => {
	const imports = collect_imports(
		'example.svelte',
		[
			'<!-- <script>import fake from "not-an-import";</script> -->',
			'<script module lang="ts">',
			"import type { WorkflowRequest } from '@svarness/domain';",
			'</script>',
			'<script lang="ts">',
			"import { prepare_workflow_request } from '@svarness/core';",
			'</script>',
			'<p>Werker</p>',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@svarness/domain', line: 3 },
		{ specifier: '@svarness/core', line: 6 },
	]);
});

test('accepts scriptless Svelte components', () => {
	assert.deepEqual(
		collect_imports('example.svelte', '<p>Werker</p>'),
		[],
	);
});
