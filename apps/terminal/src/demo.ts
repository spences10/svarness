import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Model } from '@sth/core';

const before = 'export function greet(name: string) {\n\treturn "Hello";\n}\n';
const after = 'export function greet(name: string) {\n\treturn `Hello, ${name}!`;\n}\n';

// Only the proposer is fake. Review, file I/O and the child check are real.
export async function create_demo() {
	const cwd = await mkdtemp(join(tmpdir(), 'svelte-terminal-harness-'));
	const path = 'greet.ts';
	const cleanup = () => rm(cwd, { recursive: true, force: true });
	try {
		await writeFile(join(cwd, path), before);
		await writeFile(join(cwd, 'greet.test.ts'), `import { expect, test } from 'bun:test';\nimport { greet } from './greet';\ntest('greets by name', () => expect(greet('Ada')).toBe('Hello, Ada!'));\n`);
	} catch (error) { await cleanup(); throw error; }
	const model: Model = {
		async propose() { return { after, summary: 'Use the name in the greeting (offline example).' }; },
	};
	return { cwd, path, command: [process.execPath, 'test', 'greet.test.ts'], model, cleanup };
}
