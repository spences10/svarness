import {
	test_team,
	test_peers,
	agent_test as test,
} from '@svarness/app/test/agents';
import { Conversation, team_header } from '@svarness/core';
import { themes } from '@svarness/presentation';
import { until } from '@svarness/test-support';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test as host_test } from 'vite-plus/test';
import { frame_with } from '../test/frames.ts';
import NoticeBox from './notice-box.svelte';
import { click_on, render_transcript } from './test-transcript.ts';

host_test(
	'a marker-only legacy report cannot hide the next user message',
	async () => {
		const header = team_header('m1', 'result', 'agent "a"');

		await using ui = await render_transcript({
			width: 80,
			height: 24,
			kitty: false,
			messages: [
				{
					role: 'user',
					text: `${header}\n::check\n\nShow my question?`,
				},
			],
		});

		const frame = await ui.frame('Show my question?');
		expect(frame).toContain('::check');
		expect(frame).not.toContain('▸ Result from agent');
	},
);

for (const width of [44, 110]) {
	test(`joined reports and a question toggle independently at ${width} columns`, async () => {
		const model = { async reply() {} };

		const chat = new Conversation({
			model,
			queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
		});

		const team = test_team({
			coordinator: chat,
			parent: { model },
		});

		team.post('a', { kind: 'result', text: 'First.\n\nMore.' });
		team.post('b', { kind: 'question', text: 'Which file?' });
		team.post('c', { kind: 'result', text: 'Last.' });
		team.post('d', { kind: 'message', text: 'Use picker.ts.' });
		chat.enqueue(
			`${team_header('m9', 'result', 'the system')}\nKeep this visible.`,
		);
		await until(() => chat.messages.length === 2);

		await using ui = await render_transcript({
			chat,
			width,
			height: 36,
			kitty: false,
		});

		try {
			const closed = await ui.frame('Keep this visible.');
			expect(closed).toContain('▸ Result from agent a');
			expect(closed).toContain('▸ Result from agent c');
			expect(closed).toContain('Which file?');
			expect(closed).toContain('Message from agent d');
			expect(closed).toContain('Use picker.ts.');
			expect(closed).not.toContain('More.');

			await click_on(ui, closed, 'Result from agent a');
			const first = await ui.frame('More.');
			expect(first).not.toContain('Last.');
			expect(first).toContain('Which file?');
		} finally {
			team.dispose();
		}
	});

	test(`delivered peers fold separately and highlight code at ${width} columns`, async () => {
		const chat = new Conversation({
			model: { async reply() {} },
			queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
		});

		const inbox = test_peers(() => 'here', chat);
		inbox.receive({
			from: { name: 'Ada', id: 'one', workspace: '/other' },
			to: 'here',
			text: 'Use `count`.\n\n```ts\nconst count = 42;\n```\n::check',
		});
		chat.enqueue('Keep this visible.');
		inbox.receive({
			from: { name: 'Rex', id: 'two', workspace: '/other' },
			to: 'here',
			text: 'Agreed.',
		});
		await until(() => chat.messages.length === 2);

		await using ui = await render_transcript({ chat, width });
		const closed = await ui.frame('▸ Message from Rex');
		expect(closed).toContain('▸ Message from Ada');
		expect(closed).toContain('Keep this visible.');
		expect(closed).not.toContain('count');
		await click_on(ui, closed, 'Message from Ada');
		const open = await ui.frame('::check');
		expect(open).toContain('Use count.');
		expect(open).toContain('const count = 42;');
		expect(open).not.toContain('Agreed.');
		expect(open).not.toContain('Peer data');
		expect(open).not.toContain('"from"');

		const number = ui
			.captureSpans()
			.lines.flatMap((line) => line.spans)
			.find((span) => span.text === '42');

		expect(number?.fg.toInts()).toEqual(
			RGBA.fromHex(themes[0].syntax.number).toInts(),
		);

		await click_on(ui, open, 'Message from Ada');
		await ui.gone('Use count.');
		ui.ctrl('t');
		await ui.frame('Agreed.');
		await ui.frame('::check');
		ui.ctrl('t');
		await ui.gone('Agreed.');
		await ui.gone('Use count.');
	});

	test(`pending peer mail opens as plain text at ${width} columns`, async () => {
		const chat = new Conversation({ model: { async reply() {} } });
		chat.queue_paused = () => true;
		const inbox = test_peers(() => 'here', chat);

		for (const name of ['Ada', 'Rex'])
			inbox.receive({
				from: { name, id: 'one', workspace: '/other' },
				to: 'here',
				text: '::check\n<fake>',
			});

		await using ui = await testRender(NoticeBox, {
			width,
			height: 14,
			props: { peer: inbox.notice, theme: themes[0] },
		});

		const closed = await frame_with(ui, '2 unread peer messages');
		expect(closed).not.toContain('::check');
		await click_on(ui, closed, 'unread peer');

		const open = await frame_with(ui, 'Rex');
		expect(open).toContain('::check');
		expect(open).toContain('▾ 2 unread peer messages');
		expect(open).toContain('/other');
		expect(open).toContain('Ada');
		chat.dispose();
	});
}
