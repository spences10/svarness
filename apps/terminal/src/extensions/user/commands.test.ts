import { commands } from '@svarness/app/commands/commands';
import { Questions } from '@svarness/app/questions';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { expect, test } from 'vite-plus/test';
import { UserSlot } from './index.ts';

function session() {
	const extensions = new ExtensionSettings();
	const questions = new Questions();
	const errors: string[] = [];

	const slot = new UserSlot({
		auth_path: 'auth.json',
		cwd: process.cwd(),
		questions,
		extensions,
	});

	slot.notify = (message) => errors.push(message);

	return {
		slot,
		extensions,
		questions,
		errors,
		run: (name: string, args: string) => slot.run(name, args),
		dispose: () => slot.found.dispose(),
	};
}

const mode = {
	key: 'mode',
	label: 'Mode',
	hint: 'Choose a mode',
	default: 'a',
	options: [
		{ value: 'a', label: 'A' },
		{ value: 'b', label: 'B' },
	],
};

const hello = {
	name: 'hello',
	description: 'Say hello',
	run: () => 'Hello',
};

test('commands can return reports without interpreting extension text as directives', async () => {
	const { slot, run } = session();

	const report = {
		title: 'Checks',
		sections: [
			{
				rows: [
					{
						label: 'build',
						value: 'passed',
						tone: 'success' as const,
					},
				],
			},
		],
	};

	await slot.found.register(
		(api) =>
			api.register_command({
				...hello,
				run: () => ({ ...report, lines: [{ directive: 'usage' }] }),
			}),
		'/report.ts',
	);
	expect(await run('hello', '')).toEqual({
		kind: 'message',
		text: report,
	});
});

test('commands, hooks and settings publish together, reserving every built-in name', async () => {
	const { slot, extensions, run } = session();
	const id = '/example.ts';
	extensions.add(id, 'Example', id);
	let released = 0;

	for (const name of [...commands.map((c) => c.id), hello.name]) {
		await expect(
			slot.found.register((api) => {
				api.on('dispose', () => released++);
				api.on('tool_call', () => ({ block: true }));
				api.register_setting(mode);
				api.register_command(hello);
				api.register_command({ ...hello, name });
			}, id),
		).rejects.toThrow('already taken');
	}

	expect(released).toBe(commands.length + 1);
	expect(slot.commands).toEqual([]);
	expect(extensions.rows).toHaveLength(1);
	expect(
		await slot.hooks.before!(
			{ name: 'read', input: {} },
			new AbortController().signal,
		),
	).toBeUndefined();

	const started = slot.found.register((api) => {
		const read = api.register_setting(mode);
		api.register_command({
			...hello,
			takes_args: true,
			run: (args, ctx) => `${ctx.cwd} ${args} ${read()}`,
		});
	}, id);

	expect(slot.commands).toEqual([
		{
			id: 'hello',
			label: '/hello',
			description: 'Say hello',
			takes_args: true,
		},
	]);
	await started;
	const choice = extensions.rows[1];

	if (choice.kind === 'extension') choice.cycle(1);
	expect(await run('hello', 'world')).toEqual({
		kind: 'message',
		text: `${process.cwd()} world b`,
	});
	await expect(
		slot.found.register(
			(api) => api.register_command(hello),
			'/other.ts',
		),
	).rejects.toThrow('already taken');
});

test('a command queues its questions and returns a message; dismissal and errors do not hang', async () => {
	const { slot, questions, run, errors } = session();
	await slot.found.register((api) => {
		api.register_command({
			...hello,
			async run(args, { ui }) {
				const who = await ui.select(args, ['Ana', 'Bo']);

				if (!who) return;

				return `${who}: ${await ui.input('Message?')}`;
			},
		});
		api.register_command({
			...hello,
			name: 'oops',
			run: () => {
				throw new Error('broken');
			},
		});
	});

	const pending = questions.ask(
		{
			question: 'First',
			options: [],
			multiple: false,
			free_text: true,
		},
		new AbortController().signal,
	);

	const result = run('hello', 'Who?');
	await slot.ready;
	expect(questions.pending?.items[0].question).toBe('First');

	const stop = questions.listen(() => {
		const ask = questions.pending;

		if (!ask) return;
		const [{ free_text }] = ask.items;
		questions.answer(
			ask.id,
			free_text
				? { kind: 'answered', picked: [], text: 'Hi' }
				: { kind: 'answered', picked: ['Bo'] },
		);
	});

	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	await pending;
	expect(await result).toEqual({ kind: 'message', text: 'Bo: Hi' });
	stop();
	const dismissed = run('hello', 'Anyone?');
	await slot.ready;
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	expect(await dismissed).toEqual({ kind: 'done' });
	expect(await run('oops', '')).toEqual({ kind: 'done' });
	expect(errors[0]).toContain('/oops failed: Error: broken');
});

test('stopping a turn removes a queued question; unload aborts a visible question and releases once', async () => {
	const { slot, questions, run, dispose } = session();
	let released = 0;
	await slot.found.register((api) => {
		api.register_command({
			...hello,
			run: (_, { ui }) => ui.input('Name?'),
		});
		api.on('tool_call', async (_, { ui }) => {
			if (!(await ui.confirm('Continue?'))) return { block: true };
		});
		api.on('dispose', () => {
			throw new Error('broken cleanup');
		});
		api.on('dispose', () => released++);
	});
	const input = run('hello', '');
	const turn = new AbortController();

	const before = slot.hooks.before!(
		{ name: 'read', input: {} },
		turn.signal,
	);

	await slot.ready;
	turn.abort();
	expect(await before).toContain('Blocked');
	expect(questions.pending?.items[0].question).toBe('Name?');
	dispose();
	dispose();
	expect(await input).toEqual({ kind: 'done' });
	expect(questions.pending).toBeUndefined();
	expect(slot.commands).toEqual([]);
	expect(released).toBe(1);
});

test('unloading while setup is pending releases it immediately and never publishes it', async () => {
	const { slot, dispose } = session();
	const setup = Promise.withResolvers<void>();
	let released = 0;

	const ready = slot.found.register((api) => {
		api.on('dispose', () => released++);
		api.register_command(hello);

		return setup.promise;
	});

	dispose();
	expect(released).toBe(1);
	setup.resolve();
	await ready;
	expect(released).toBe(1);
	expect(slot.commands).toEqual([]);
});

test('file reports use the turn signal, isolate failures and join Markdown in order', async () => {
	const { slot, errors } = session();
	await slot.found.register((api) => {
		api.on('files_changed', ({ files }) => files.join(', '));
		api.on('files_changed', () => {
			throw new Error('bad reporter');
		});
		api.on('files_changed', (_, ctx) => ctx.cwd);
	});
	const turn = new AbortController();
	expect(await slot.report(['x', 'y'], turn.signal)).toBe(
		`x, y\n\n${process.cwd()}`,
	);
	turn.abort();
	expect(await slot.report(['z'], turn.signal)).toBeUndefined();
	expect(errors).toHaveLength(1);
	expect(errors[0]).toContain('bad reporter');
});
