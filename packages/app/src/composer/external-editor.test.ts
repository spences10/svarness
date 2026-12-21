import { existsSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { external_edit } from './external-editor.ts';

test('external edits round-trip literally, clean up and restore the terminal even after failure', async () => {
	const calls: string[] = [];

	const terminal = {
		async suspend() {
			calls.push('suspend');
		},
		async resume() {
			calls.push('resume');
		},
	};

	const original = '$(echo hi)\n\n`code`\n👋';

	const result = await external_edit(
		original,
		terminal,
		`node -e "const f = process.argv[1]; require('node:fs').appendFileSync(f, f);"`,
	);

	expect(result.slice(0, original.length)).toBe(original);
	expect(result.slice(original.length)).toMatch(/prompt\.md$/);
	expect(existsSync(result.slice(original.length))).toBe(false);
	await expect(
		external_edit(original, terminal, 'node -e "process.exit(2)"'),
	).rejects.toThrow('Editor exited with 2');
	expect(calls).toEqual(['suspend', 'resume', 'suspend', 'resume']);
});
