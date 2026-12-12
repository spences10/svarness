import { afterEach, expect, test } from 'vite-plus/test';
import { fileURLToPath } from 'node:url';
import { LspClient, StartError } from './client.ts';

const fake = fileURLToPath(
	new URL('./fake-server.ts', import.meta.url),
);

const uri = 'file:///work/a.ts';
const started: LspClient[] = [];

async function client(env: Record<string, string> = {}) {
	const made = new LspClient({
		command: process.execPath,
		args: [fake],
		root_uri: 'file:///work',
		language_id: () => 'typescript',
		env: { ...process.env, ...env },
	});

	started.push(made);
	await made.start();

	return made;
}

afterEach(async () => {
	await Promise.all(started.splice(0).map((c) => c.stop()));
});

test.each(['push', 'pull'])(
	'%s diagnostics: new text drops old results; silence is not clean',
	async (mode) => {
		const c = await client({
			FAKE_PULL: mode === 'pull' ? '1' : '0',
		});

		c.open(uri, 'const x = 1;');
		expect(await c.diagnostics(uri, 2000)).toEqual([]);
		c.open(uri, 'ERROR');
		expect(await c.diagnostics(uri, 2000)).toMatchObject([
			{ message: 'bad', range: { start: { line: 0, character: 2 } } },
		]);
		c.open(uri, 'SILENT');
		expect(await c.diagnostics(uri, 100)).toBeNull();
		c.open(uri, 'fixed');
		expect(await c.diagnostics(uri, 2000)).toEqual([]);
	},
);

test('diagnostics for an earlier version never answer for the current text', async () => {
	const c = await client();

	c.open(uri, 'STALE');
	expect(await c.diagnostics(uri, 2000)).toEqual([]);
});

test('a pull protocol error is a failure even when it says timed out', async () => {
	const c = await client({ FAKE_PULL: '1' });

	c.open(uri, 'REJECT');
	await expect(c.diagnostics(uri, 2000)).rejects.toThrow(
		'LSP error -32603: timed out',
	);
});

test('a document that was never opened has no result', async () => {
	const c = await client();

	expect(await c.diagnostics(uri, 50)).toBeNull();
});

test('hover, definition, references and symbols are parsed', async () => {
	const c = await client();
	const at = { line: 0, character: 0 };

	c.open(uri, 'x');
	expect((await c.hover(uri, at))?.contents).toBe('a number');
	expect(await c.definition(uri, at)).toHaveLength(1);
	expect(await c.references(uri, at, true)).toHaveLength(2);
	const [thing] = await c.document_symbols(uri);

	expect(thing.name).toBe('Thing');
	expect(thing.children?.[0].name).toBe('run');
});

test('a missing command fails the start with its code', async () => {
	const c = new LspClient({
		command: 'svarness-no-such-server',
		args: [],
		root_uri: 'file:///work',
		language_id: () => 'typescript',
	});

	const error = await c.start().catch((e) => e);

	expect(error).toBeInstanceOf(StartError);
	expect(error.code).toBe('ENOENT');
});
