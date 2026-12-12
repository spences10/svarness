import { expect, test } from 'vite-plus/test';
import type { SpeechHandlers } from './provider.ts';
import {
	open_talk_socket,
	parse_talk_event,
	parse_talk_state,
	type TalkSocketEvent,
} from './socket.ts';
import { setTimeout as sleep } from 'node:timers/promises';

function peer() {
	const sent: TalkSocketEvent[] = [];
	let closed = false;

	return {
		sent,
		closed: () => closed,
		send: (event: TalkSocketEvent) => void sent.push(event),
		close: () => void (closed = true),
	};
}

test('audio goes to the session, and finish ends with done after the last words', async () => {
	const audio: number[] = [];
	let on!: SpeechHandlers;
	const p = peer();

	const socket = open_talk_socket((handlers) => {
		on = handlers;

		return {
			send: (pcm) => void audio.push(pcm.byteLength),
			async finish() {
				on.transcript({ text: 'hello there', final: true });
			},
			cancel() {},
		};
	}, p);

	socket.message(new Uint8Array(640));
	on.transcript({ text: 'hel', final: false });
	socket.message('finish');
	await sleep(0);

	expect(audio).toEqual([640]);
	expect(p.sent).toEqual([
		{ kind: 'transcript', text: 'hel', final: false },
		{ kind: 'transcript', text: 'hello there', final: true },
		{ kind: 'done' },
	]);
	expect(p.closed()).toBe(true);
});

test('talk that is off reports why and closes', () => {
	const p = peer();

	open_talk_socket(() => {
		throw new Error('Talk is off. /talk setup or /talk on.');
	}, p);

	expect(p.sent).toEqual([
		{
			kind: 'error',
			message: 'Talk is off. /talk setup or /talk on.',
		},
	]);
	expect(p.closed()).toBe(true);
});

test('cancel and a closed page both cancel the session', () => {
	let cancelled = 0;

	const listen = () => ({
		send() {},
		finish: async () => {},
		cancel: () => {
			cancelled++;
		},
	});

	const first = peer();
	open_talk_socket(listen, first).message('cancel');
	expect(first.closed()).toBe(true);
	expect(first.sent).toEqual([]);

	open_talk_socket(listen, peer()).close();
	expect(cancelled).toBe(2);
});

test('talk state requires a ready flag and a note', () => {
	const state = { ready: true, note: 'Local' };
	expect(parse_talk_state(JSON.stringify(state))).toEqual(state);
	expect(parse_talk_state('{"ready":true}')).toBeUndefined();
	expect(parse_talk_state('not json')).toBeUndefined();
});

test('only well-formed events are read', () => {
	expect(
		parse_talk_event(
			'{"kind":"transcript","text":"hi","final":true}',
		),
	).toEqual({ kind: 'transcript', text: 'hi', final: true });
	expect(parse_talk_event('{"kind":"done"}')).toEqual({
		kind: 'done',
	});
	expect(parse_talk_event('{"kind":"transcript","text":1}')).toBe(
		undefined,
	);
	expect(parse_talk_event('not json')).toBe(undefined);
});
