import { Settings } from '@svarness/app/settings/settings.svelte';
import { settings_store } from '../../test/settings.ts';
import { Questions, type Answer } from '@svarness/ask-user';
import type { ExtraTool, JsonObject } from '@svarness/domain';
import { beforeEach, expect, test } from 'vite-plus/test';
import {
	extension_tools,
	extensions,
	start_extensions,
} from '../index.ts';

const live = () => new AbortController();
const bundles = extensions.filter((entry) => entry.id === 'ask-user');

const tool_test = test.runIf(bundles.length > 0);

let questions: Questions;
let tool: ExtraTool;

beforeEach(async () => {
	questions = new Questions();

	const runtime = start_extensions(
		{ cwd: '', auth_path: '', questions },
		bundles,
	);

	await runtime.user.ready;
	[tool] = extension_tools(runtime);

	return () => runtime.user.found.dispose();
});

tool_test(
	'saved off survives restart and both switches apply on the next turn',
	async () => {
		const store = settings_store();
		store.setSetting('ask_user', 'off');

		const open = async (interactive: boolean) => {
			const { extensions } = new Settings(store);

			const runtime = start_extensions(
				{ cwd: '', auth_path: '', extensions, interactive },
				bundles,
			);

			await runtime.user.ready;
			expect(runtime.user.found.failed).toEqual([]);

			return {
				names: () => extension_tools(runtime).map(({ name }) => name),
				toggle: () => extensions.toggle('ask-user'),
				close: () => runtime.user.found.dispose(),
			};
		};

		const first = await open(true);
		expect(first.names()).toEqual([]);
		first.toggle();
		expect(first.names()).toEqual(['ask_user']);
		first.toggle();
		expect(first.names()).toEqual([]);
		first.close();
		const next = await open(true);
		expect(next.names()).toEqual([]);
		next.toggle();
		expect(next.names()).toEqual(['ask_user']);
		next.close();
		const print = await open(false);
		expect(print.names()).toEqual([]);
		print.close();
	},
);

const args: JsonObject = {
	question: 'Which package?',
	options: [
		{ label: 'core', description: 'Conversation state' },
		{ label: 'model' },
		{ label: 'web' },
	],
};

function asked(given: JsonObject, signal = live().signal) {
	return tool.run(given, signal);
}

tool_test(
	'a single choice comes back as the tool result, and the reply shows both',
	async () => {
		const result = asked(args);

		expect(questions.pending?.items[0].question).toBe(
			'Which package?',
		);
		expect(questions.pending?.items[0].multiple).toBe(false);

		expect(
			questions.answer(questions.pending!.id, {
				kind: 'answered',
				picked: ['model'],
			}),
		).toBe(true);

		expect(await result).toEqual({
			text: 'The user chose: model.',
			shown: '> **Asked:** Which package?\n> **Answered:** model',
		});
		expect(questions.pending).toBeUndefined();
	},
);

tool_test(
	'several choices and typed words are told together',
	async () => {
		const result = asked({ ...args, multi_select: true });

		questions.answer(questions.pending!.id, {
			kind: 'answered',
			picked: ['core', 'web'],
			text: 'and docs',
		});

		const done = await result;

		expect(done.text).toBe(
			'The user chose: core; web.\nThe user typed: and docs',
		);
		expect(done.shown).toContain('**Answered:** core; web; and docs');
	},
);

tool_test(
	'Esc dismisses: the model is told to carry on, and nothing is an error',
	async () => {
		const result = asked(args);

		questions.answer(questions.pending!.id, { kind: 'dismissed' });
		const done = await result;

		expect(done.text).toContain('dismissed the question');
		expect(done.text).toContain('Carry on');
		expect(done.is_error).toBeUndefined();
		expect(done.shown).toContain('*Dismissed*');
	},
);

tool_test(
	'stopping the turn cancels the wait and clears the question',
	async () => {
		const stop = live();
		const result = asked(args, stop.signal);
		const seen: (number | undefined)[] = [];
		questions.listen(() => seen.push(questions.pending?.id));

		stop.abort();
		const done = await result;

		expect(done.text).toContain('stopped');
		expect(done.shown).toBeUndefined();
		expect(questions.pending).toBeUndefined();
		expect(seen).toEqual([undefined]);

		expect((await asked(args, stop.signal)).text).toContain(
			'stopped',
		);
		expect(questions.pending).toBeUndefined();
	},
);

tool_test(
	'an answer that does not fit, or is late, changes nothing',
	async () => {
		const result = asked({ ...args, free_text: false });
		const id = questions.pending!.id;

		const bad: Answer[] = [
			{ kind: 'answered', picked: ['nope'] },
			{ kind: 'answered', picked: ['core', 'web'] },
			{ kind: 'answered', picked: [] },
			{ kind: 'answered', picked: ['core'], text: 'typed' },
		];

		for (const answer of bad)
			expect(questions.answer(id, answer)).toBe(false);

		expect(questions.answer(id + 1, { kind: 'dismissed' })).toBe(
			false,
		);
		expect(questions.pending?.id).toBe(id);

		questions.answer(id, { kind: 'dismissed' });
		await result;
		expect(questions.answer(id, { kind: 'dismissed' })).toBe(false);
	},
);

tool_test(
	'a second model question fails instead of queuing behind the first',
	async () => {
		const first = asked(args);
		const id = questions.pending!.id;

		await expect(asked(args)).rejects.toThrow('Another question');
		expect(questions.answer(id, { kind: 'dismissed' })).toBe(true);
		await first;
		expect(questions.pending).toBeUndefined();
	},
);

tool_test(
	'a form waits for one valid answer per tab and releases no answers if stopped',
	async () => {
		const turn = live();

		const result = asked(
			{
				questions: [
					args,
					{ ...args, question: 'Also?', free_text: false },
				],
			},
			turn.signal,
		);

		const id = questions.pending!.id;
		const first = { picked: ['core'] };
		expect(questions.answer(id, { kind: 'answered', ...first })).toBe(
			false,
		);
		expect(
			questions.answer(id, { kind: 'submitted', answers: [first] }),
		).toBe(false);
		expect(
			questions.answer(id, {
				kind: 'submitted',
				answers: [first, { picked: [], text: 'other' }],
			}),
		).toBe(false);
		expect(questions.pending?.id).toBe(id);
		turn.abort();
		expect((await result).text).toContain('stopped');
		expect(questions.pending).toBeUndefined();
	},
);

tool_test(
	'a reviewed form returns all answers in order or none on dismissal',
	async () => {
		const group = {
			questions: [args, { ...args, question: 'Also?' }],
		};

		const submit = asked(group);
		questions.answer(questions.pending!.id, {
			kind: 'submitted',
			answers: [
				{ picked: ['web'] },
				{ picked: ['core'], text: ' and   docs ' },
			],
		});
		const done = await submit;
		expect(JSON.parse(done.text)).toEqual([
			{ question: 'Which package?', picked: ['web'] },
			{ question: 'Also?', picked: ['core'], text: 'and docs' },
		]);
		expect(done.shown).toContain('core; and docs');
		const dismiss = asked(group);
		questions.answer(questions.pending!.id, { kind: 'dismissed' });
		const cancelled = await dismiss;
		expect(cancelled.text).toContain('No answers were submitted');
		expect(cancelled.shown).not.toMatch(/web|core/);
	},
);

tool_test(
	'bad arguments are an error to the model, not a question',
	async () => {
		const cases: JsonObject[] = [
			{},
			{ question: 'q' },
			{ question: 'q', options: [] },
			{ question: 'q', options: [{ label: '' }] },
			{ question: 'q', options: [{ label: 'a' }, { label: 'a' }] },
			{ questions: [args] },
			{ questions: [args, { question: 'Text only?' }] },
			{ questions: Array(9).fill(args) },
			{ questions: [args, { ...args, options: [] }] },
			{ ...args, questions: [args, args] },
		];

		for (const bad of cases) {
			const result = await asked(bad);
			expect(result.is_error).toBe(true);
			expect(result.text).toStartWith('Invalid ask_user arguments');
		}

		expect(questions.pending).toBeUndefined();
	},
);
