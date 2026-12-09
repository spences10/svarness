import type { ChatMessage } from '@svarness/core';
import type { TitleSource } from '@svarness/history';
import { expect, test } from 'vite-plus/test';
import { create_namer } from './naming.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const exchange: ChatMessage[] = [
	{ role: 'user', text: 'why is it slow' },
	{ role: 'assistant', text: 'the query is unbounded' },
];

function setup(
	options: {
		answer?: () => Promise<string | undefined>;
		source?: TitleSource;
		enabled?: boolean;
		can_name?: boolean;
	} = {},
) {
	const written: [string, string][] = [];
	const asked: AbortSignal[] = [];
	let id = 'one';
	let source = options.source ?? 'derived';
	let enabled = options.enabled ?? true;

	const namer = create_namer({
		side: {
			can_name: options.can_name ?? true,
			async name(_messages, signal) {
				asked.push(signal);

				return (options.answer ?? (async () => 'slow-query'))();
			},
		},
		current: () => id,
		title: () => ({ source }),
		write: (target, name) => written.push([target, name]),
		enabled: () => enabled,
	});

	return {
		namer,
		written,
		asked,
		switch_to: (next: string) => (id = next),
		set_source: (next: TitleSource) => (source = next),
		set_enabled: (next: boolean) => (enabled = next),
	};
}

const settle = () => sleep(5);

test('names the session once, after its first exchange settles', async () => {
	const s = setup();
	s.namer.consider(exchange);
	s.namer.consider(exchange);
	await settle();

	expect(s.written).toEqual([['one', 'slow-query']]);
	expect(s.asked).toHaveLength(1);
});

test('waits for a reply: a question alone is not an exchange', async () => {
	const s = setup();
	s.namer.consider(exchange.slice(0, 1));
	s.namer.consider([...exchange, { role: 'user', text: 'and now?' }]);
	await settle();

	expect(s.asked).toHaveLength(0);
});

test('names only the first exchange, not a later one', async () => {
	const s = setup();
	s.namer.consider([
		...exchange,
		{ role: 'user', text: 'next' },
		{ role: 'assistant', text: 'done' },
	]);
	await settle();

	expect(s.asked).toHaveLength(0);
});

test('never replaces a manual name, before or during the request', async () => {
	const manual = setup({ source: 'manual' });
	manual.namer.consider(exchange);
	await settle();
	expect(manual.asked).toHaveLength(0);

	const gate = Promise.withResolvers<string>();
	const racing = setup({ answer: () => gate.promise });
	racing.namer.consider(exchange);
	racing.set_source('manual');
	gate.resolve('slow-query');
	await settle();
	expect(racing.asked).toHaveLength(1);
	expect(racing.written).toEqual([]);
});

test('an empty answer or a failure leaves the title alone', async () => {
	const empty = setup({ answer: async () => undefined });
	empty.namer.consider(exchange);

	const failing = setup({
		answer: async () => {
			throw new Error('provider down');
		},
	});

	failing.namer.consider(exchange);
	await settle();

	expect(empty.written).toEqual([]);
	expect(failing.written).toEqual([]);
	// Not asked again after a failure.
	failing.namer.consider(exchange);
	expect(failing.asked).toHaveLength(1);
});

test('the setting off, or a model that cannot name, makes no request', async () => {
	const off = setup({ enabled: false });
	off.namer.consider(exchange);
	const none = setup({ can_name: false });
	none.namer.consider(exchange);
	await settle();

	expect(off.asked).toHaveLength(0);
	expect(none.asked).toHaveLength(0);

	off.set_enabled(true);
	off.namer.consider(exchange);
	expect(off.asked).toHaveLength(1);
});

test('a name that arrives in another session is dropped', async () => {
	const gate = Promise.withResolvers<string>();
	const s = setup({ answer: () => gate.promise });
	s.namer.consider(exchange);
	s.switch_to('two');
	gate.resolve('slow-query');
	await settle();

	expect(s.written).toEqual([]);
});

test('cancel aborts the request, and a loaded session is not named', async () => {
	const gate = Promise.withResolvers<string>();
	const s = setup({ answer: () => gate.promise });
	s.namer.consider(exchange);
	s.namer.cancel();
	expect(s.asked[0].aborted).toBe(true);
	gate.resolve('slow-query');
	await settle();
	expect(s.written).toEqual([]);

	s.namer.skip('one');
	s.switch_to('loaded');
	s.namer.skip('loaded');
	s.namer.consider(exchange);
	expect(s.asked).toHaveLength(1);
});
