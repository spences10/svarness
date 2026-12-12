import {
	max_text,
	type Ask,
	type AskSocketEvent,
} from '@svarness/ask-user';
import { expect, test, vi } from 'vite-plus/test';
import { AskUser } from './ask-user.svelte.ts';
import { render } from 'svelte/server';
import Form from './form.svelte';

const ask: Ask = {
	id: 4,
	question: 'Which package?',
	options: [
		{ label: 'core', description: 'Conversation state' },
		{ label: 'web' },
	],
	multiple: false,
	free_text: true,
};

const html = (given: Ask) =>
	render(Form, {
		props: { ask: given, answer: () => {}, dismiss: () => {} },
	})
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+/g, ' ');

test('the browser keeps invalid answers editable and waits for acceptance', async () => {
	const send = vi.fn();
	let receive!: (data: AskSocketEvent) => void;

	class Socket {
		static OPEN = 1;
		readyState = Socket.OPEN;
		send = send;
		set onmessage(listener: (event: { data: string }) => void) {
			receive = (data) => listener({ data: JSON.stringify(data) });
		}
		close() {}
	}

	const asking = new AskUser();
	vi.stubGlobal('location', { host: 'localhost' });
	vi.stubGlobal('fetch', async () =>
		Response.json({ available: true }),
	);
	vi.stubGlobal('WebSocket', Socket);

	try {
		await asking.start();
		receive({ kind: 'ask', ask });
		const limit = 'a'.repeat(max_text);
		asking.answer(['core'], limit + 'x');
		asking.answer(['core', 'web'], '');
		asking.answer(['unknown'], '');
		asking.answer([], '   ');
		expect(send).not.toHaveBeenCalled();
		expect(asking.ask).toEqual(ask);

		asking.answer(['core'], ` ${limit} `);
		expect(send).toHaveBeenCalledWith(
			JSON.stringify({
				kind: 'answer',
				id: ask.id,
				picked: ['core'],
				text: limit,
			}),
		);
		expect(asking.ask).toEqual(ask);
		receive({ kind: 'idle' });
		expect(asking.ask).toBeUndefined();
	} finally {
		asking.dispose();
		vi.unstubAllGlobals();
	}
});

test('a single choice is radios with descriptions, a typed answer and a hint for Esc', () => {
	const page = html(ask);

	expect(page).toContain('<legend>Which package?</legend>');
	expect(page.match(/type="radio"/g)).toHaveLength(2);
	expect(page).toContain('<small>Conversation state</small>');
	expect(page).toContain('Or type your own answer');
	expect(page).toContain('Esc dismisses');
	// Keys answer, as in the terminal; nothing is chosen yet, so it says so.
	expect(page).not.toContain('<button');
	expect(page).toContain('Enter answers once you choose or type one');
});

test('several choices are checkboxes, and typed answers can be turned off', () => {
	const page = html({ ...ask, multiple: true, free_text: false });

	expect(page.match(/type="checkbox"/g)).toHaveLength(2);
	expect(page).not.toContain('type="radio"');
	expect(page).not.toContain('Or type your own answer');
	expect(page).toContain('Space ticks · Enter answers');
});

test("the app's own question says what dismissing it means", () => {
	expect(html(ask)).toContain(
		'Esc dismisses; the model carries on without an answer',
	);

	const page = html({ ...ask, dismissed: 'asked again next start' });

	expect(page).toContain('Esc dismisses; asked again next start');
	expect(page).toContain('aria-label="Question"');
});
