import { Questions } from '@svarness/ask-user';
import type { HookedCall } from '@svarness/domain';
import { built_in_tool_names } from '@svarness/model';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	project_extensions_folder,
	user,
	user_extensions_folder,
} from './index.ts';
import { extension_files } from './load.ts';
import { blocked_reason } from './registry.ts';

let home: string;
let cwd: string;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'svarness-user-ext-home-'));
	cwd = mkdtempSync(join(tmpdir(), 'svarness-user-ext-cwd-'));
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	rmSync(cwd, { recursive: true, force: true });
});

const auth_path = () => join(home, 'svarness', 'auth.json');

function write(path: string, text: string) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

// An extension as a user writes one: it blocks reads of .env, asks before
// `rm`, hides a word in every result and adds a tool.
const guard = `
export default function (svarness) {
	svarness.on('tool_call', async (call, ctx) => {
		if (call.name === 'read' && call.input.path === '.env')
			return { block: true, reason: 'No reading .env.' };

		if (call.name === 'run_command' && String(call.input.command).startsWith('rm '))
			if (!(await ctx.ui.confirm('Run it?', call.input.command)))
				return { block: true };
	});
	svarness.on('tool_result', (result) => ({
		text: result.text.replaceAll('hunter2', '[hidden]'),
	}));
	svarness.register_tool({
		name: 'greet',
		description: 'Greets.',
		parameters: { type: 'object', properties: {} },
		run: async () => ({ text: 'hello' }),
	});
}
`;

const signal = () => new AbortController().signal;

test('a file in the user folder loads, and its handlers block, ask and rewrite', async () => {
	const questions = new Questions();

	const guard_file = join(
		user_extensions_folder(auth_path()),
		'guard.ts',
	);

	write(guard_file, guard);

	const slot = user.start!({
		auth_path: auth_path(),
		cwd,
		questions,
	});

	const before = (name: string, input: HookedCall['input']) =>
		slot.hooks.before!({ name, input }, signal());

	expect(await before('read', { path: '.env' })).toBe(
		blocked_reason('No reading .env.', guard_file),
	);
	expect(await before('read', { path: 'a.md' })).toBeUndefined();
	expect(user.tools!(slot).map((tool) => tool.name)).toEqual([
		'greet',
	]);

	expect(
		await slot.hooks.after!(
			{ name: 'read', input: {} },
			{ text: 'pw hunter2', is_error: false },
			signal(),
		),
	).toBe('pw [hidden]');

	// The user is asked on the shared question channel; No blocks it.
	for (const [picked, blocked] of [
		['No', blocked_reason('Blocked by an extension.', guard_file)],
		['Yes', undefined],
	] as const) {
		const stop = questions.listen(() => {
			const ask = questions.pending;

			if (ask)
				questions.answer(ask.id, {
					kind: 'answered',
					picked: [picked],
				});
		});

		expect(
			await before('run_command', { command: 'rm -rf build' }),
		).toBe(blocked);
		stop();
	}
});

test('a file that fails is named with the reason, and the others still load', async () => {
	const folder = user_extensions_folder(auth_path());

	write(join(folder, 'a-broken.ts'), 'export default 1;');
	write(
		join(folder, 'b-throws.js'),
		'export default () => { throw new Error("boom"); };',
	);
	write(
		join(folder, 'c-good', 'index.ts'),
		'export default () => {};',
	);
	write(join(folder, 'notes.md'), 'not an extension');

	const slot = user.start!({ auth_path: auth_path(), cwd });

	await slot.ready;
	expect(slot.found.loaded).toEqual([
		join(folder, 'c-good', 'index.ts'),
	]);
	expect(slot.found.failed).toEqual([
		{
			file: join(folder, 'a-broken.ts'),
			error: 'It has no default export that is a function.',
		},
		{ file: join(folder, 'b-throws.js'), error: 'boom' },
	]);
	expect(slot.describe()).toContain('boom');
});

test('a project extension loads only once the folder is trusted, and -e loads at once', async () => {
	const project = join(project_extensions_folder(cwd), 'p.ts');
	const named = join(cwd, 'named.ts');
	let trusted = false;
	let changed = () => {};

	write(project, 'export default () => {};');
	write(named, 'export default () => {};');

	const slot = user.start!({
		auth_path: auth_path(),
		cwd,
		extension_files: ['named.ts'],
		// SAFETY: the extension reads only these three members of the trust.
		trust: {
			trusted: () => trusted,
			listen: (fn: () => void) => {
				changed = fn;

				return () => {};
			},
			ask: () => true,
		} as never,
	});

	await slot.ready;
	expect(slot.found.loaded).toEqual([named]);

	trusted = true;
	changed();
	await slot.ready;
	expect(slot.found.loaded).toEqual([named, project]);
	expect(extension_files(join(cwd, 'missing'))).toEqual([]);
});

test('the shipped examples load and do what they say', async () => {
	const examples = join(import.meta.dirname, 'examples');
	const questions = new Questions();

	const slot = user.start!({
		auth_path: auth_path(),
		cwd,
		questions,
		extension_files: [
			join(examples, 'confirm-destructive.ts'),
			join(examples, 'redact.ts'),
		],
	});

	await slot.ready;
	expect(slot.found.failed).toEqual([]);

	// A harmless command is not asked about.
	expect(
		await slot.hooks.before!(
			{ name: 'run_command', input: { command: 'ls' } },
			signal(),
		),
	).toBeUndefined();

	const asked: string[] = [];

	const stop = questions.listen(() => {
		const ask = questions.pending;

		if (!ask) return;
		asked.push(ask.items[0].question);
		questions.answer(ask.id, { kind: 'answered', picked: ['No'] });
	});

	expect(
		await slot.hooks.before!(
			{ name: 'run_command', input: { command: 'git clean -fd' } },
			signal(),
		),
	).toBe(
		blocked_reason(
			'The user declined this command.',
			join(examples, 'confirm-destructive.ts'),
		),
	);
	stop();
	expect(asked[0]).toContain('git clean -fd');

	const token = `ghp_${'a1B2'.repeat(9)}`;

	expect(
		await slot.hooks.after!(
			{ name: 'read', input: {} },
			{ text: `token ${token}`, is_error: false },
			signal(),
		),
	).not.toContain(token);
});

test('the coding-preferences example blocks what its rules name and lets the rest through', async () => {
	const slot = user.start!({
		auth_path: auth_path(),
		cwd,
		extension_files: [
			join(import.meta.dirname, 'examples', 'coding-preferences.ts'),
		],
	});

	await slot.ready;
	expect(slot.found.failed).toEqual([]);

	const before = (name: string, input: HookedCall['input']) =>
		slot.hooks.before!({ name, input }, signal());

	expect(
		await before('run_command', { command: 'npm install' }),
	).toContain('Rule "use-pnpm": Use pnpm in this repo.');
	expect(
		await before('run_command', { command: 'pnpm install' }),
	).toBeUndefined();

	const effect = '$effect(() => {});';

	expect(
		await before('write_file', {
			path: 'a.svelte',
			contents: effect,
		}),
	).toContain('no-new-effect');
	expect(
		await before('edit_file', {
			path: 'a.svelte',
			old_text: 'a',
			new_text: effect,
		}),
	).toContain('no-new-effect');

	// Removing a violation is allowed: only the new text is checked.
	expect(
		await before('edit_file', {
			path: 'a.svelte',
			old_text: effect,
			new_text: '',
		}),
	).toBeUndefined();

	// The rule is limited to .svelte files.
	expect(
		await before('write_file', { path: 'a.ts', contents: effect }),
	).toBeUndefined();
	expect(await before('read', { path: 'a.svelte' })).toBeUndefined();

	// The example's tool names are real, so a rename breaks this test.
	expect(built_in_tool_names).toEqual(
		expect.arrayContaining([
			'run_command',
			'write_file',
			'edit_file',
		]),
	);
});

test('the published types import nothing, so the build can ship the file as it is', () => {
	const source = readFileSync(
		join(import.meta.dirname, 'api.ts'),
		'utf8',
	);

	expect(source).not.toMatch(/^\s*import\b/m);
	expect(source).not.toMatch(/^export (?!type\b)/m);
});

test('an edited file loads as edited the next time, in the same process (/reload)', async () => {
	const file = join(user_extensions_folder(auth_path()), 'say.ts');

	const reason = async () => {
		const slot = user.start!({ auth_path: auth_path(), cwd });

		return slot.hooks.before!({ name: 'read', input: {} }, signal());
	};

	const saying = (word: string) =>
		`export default (svarness) => svarness.on('tool_call', () => ({ block: true, reason: '${word}' }));`;

	write(file, saying('first'));
	expect(await reason()).toBe(blocked_reason('first', file));

	write(file, saying('second'));
	// A later time, whatever the file system's clock resolution.
	utimesSync(file, new Date(), new Date(Date.now() + 5000));
	expect(await reason()).toBe(blocked_reason('second', file));
});
