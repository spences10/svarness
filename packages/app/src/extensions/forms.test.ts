import type { ExtensionQuestion } from '@svarness/domain/extension-api';
import { expect, test } from 'vite-plus/test';
import { Questions } from '../questions.ts';
import { extension_ui } from './forms.ts';

function prompts(questions = new Questions()) {
	const turn = new AbortController();
	const ui = extension_ui(questions, turn.signal, () => {});

	return { questions, turn, ui };
}

const name_field = { question: 'Name?' };
const details_form = [name_field, { question: 'Email?' }];

test('a single field returns one selection, not the channel response', async () => {
	const { questions, ui } = prompts();
	const result = ui.form([name_field]);
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: [],
		text: 'Bo',
	});
	expect(await result).toEqual([{ picked: [], text: 'Bo' }]);
});

test('a queued form can be cancelled without disturbing the visible form', async () => {
	const { questions, ui } = prompts();
	const queued = prompts(questions);
	const first = ui.form(details_form);
	const id = questions.pending!.id;
	const second = queued.ui.form(details_form);
	queued.turn.abort();
	expect(await second).toBeUndefined();
	expect(questions.pending?.id).toBe(id);
	questions.answer(id, { kind: 'dismissed' });
	expect(await first).toBeUndefined();
	expect(questions.pending).toBeUndefined();
});

test('stopping a visible form clears it and prevents reopening', async () => {
	const { questions, turn, ui } = prompts();
	const result = ui.form(details_form);
	expect(questions.pending?.items).toHaveLength(2);
	turn.abort();
	expect(await result).toBeUndefined();
	expect(await ui.form(details_form)).toBeUndefined();
	expect(questions.pending).toBeUndefined();
});

test('without a panel, forms cancel but notifications work until stopped', async () => {
	const turn = new AbortController();
	const messages: string[] = [];

	const ui = extension_ui(undefined, turn.signal, (text) =>
		messages.push(text),
	);

	expect(await ui.form(details_form)).toBeUndefined();
	ui.notify('ready');
	turn.abort();
	ui.notify('late');
	expect(messages).toEqual(['ready']);
});

test('invalid forms reject before opening a panel', async () => {
	const { questions, ui } = prompts();

	const cases: ExtensionQuestion[][] = [
		[],
		Array(9).fill(name_field),
		[name_field, { question: '  ' }],
		[{ ...name_field, free_text: false }],
		[{ ...name_field, multi_select: true }],
		[{ ...name_field, options: [] }],
		[{ ...name_field, options: [{ label: ' ' }] }],
		[{ ...name_field, options: [{ label: 'a' }, { label: ' a' }] }],
	];

	for (const items of cases) {
		await expect(ui.form(items)).rejects.toThrow('Invalid form');
		expect(questions.pending).toBeUndefined();
	}
});
