import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished, test } from 'vite-plus/test';

// Vitest replaces Node's module loader, so this runs in plain Node.
const script = `
import { utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [folder, source] = process.argv.slice(2);
const { module_url } = await import(source);
const at = (name) => join(folder, name);
let edits = 0;
const edit = (name, text) => {
	writeFileSync(at(name), text);
	const time = new Date(Date.now() + ++edits * 5000);
	utimesSync(at(name), time, time);
};
const seen = [];
const load = async () => {
	try {
		seen.push((await import(module_url(at('index.js')))).default());
	} catch (error) {
		seen.push(error.code);
	}
};
edit('index.js', "import { say } from './lib.js'; let calls = 0; export default () => say() + ++calls;");
edit('lib.js', "import { word } from './word.js'; export const say = () => word;");
edit('word.js', "export const word = 'first';");
await load();
await load();
edit('word.js', "export const word = 'second';");
await load();
edit('word.js', "export { word } from './added.js';");
await load();
edit('added.js', "export const word = 'third';");
await load();
console.log(JSON.stringify(seen));
`;

test('a changed import reloads the extension, and an unchanged one stays loaded', () => {
	const folder = mkdtempSync(join(tmpdir(), 'svarness-reload-'));
	onTestFinished(() => rmSync(folder, { recursive: true }));
	writeFileSync(join(folder, 'package.json'), '{"type":"module"}');
	writeFileSync(join(folder, 'run.mjs'), script);

	const output = execFileSync(
		process.execPath,
		[
			join(folder, 'run.mjs'),
			folder,
			fileURLToPath(new URL('./module-url.ts', import.meta.url)),
		],
		{ encoding: 'utf8' },
	);

	expect(JSON.parse(output)).toEqual([
		'first1',
		'first2',
		'second1',
		'ERR_MODULE_NOT_FOUND',
		'third1',
	]);
});
