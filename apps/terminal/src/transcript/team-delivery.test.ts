import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation, team_header } from '@svarness/core';
import { PeerInbox, Team } from '@svarness/team';
import { until } from '@svarness/test-support';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import NoticeBox from './notice-box.svelte';

async function click_delivery(
	ui: Awaited<ReturnType<typeof testRender>>,
	frame: string,
	label: string,
) {
	const lines = frame.split('\n');
	const row = lines.findIndex((l) => l.includes(label));
	await ui.mockMouse.click(lines[row].indexOf(label), row);
}

test('a marker-only legacy report cannot hide the next user message', async () => {
	const chat = new Conversation({ model: { async reply() {} } });
	const header = team_header('m1', 'result', 'agent "a"');
	chat.restore([
		{ role: 'user', text: `${header}\n::check\n\nShow my question?` },
	]);

	const ui = await testRender(App, {
		width: 80,
		height: 24,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});

	try {
		const frame = await ui.waitForFrame((s) =>
			s.includes('Show my question?'),
		);

		expect(frame).toContain('::check');
		expect(frame).not.toContain('▸ Result from agent');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

for (const width of [44, 110]) {
	test(`joined reports and a question toggle independently at ${width} columns`, async () => {
		const model = { async reply() {} };

		const chat = new Conversation({
			model,
			queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
		});

		const team = new Team({ coordinator: chat, parent: { model } });
		team.post('a', { kind: 'result', text: 'First.\n\nMore.' });
		team.post('b', { kind: 'question', text: 'Which file?' });
		team.post('c', { kind: 'result', text: 'Last.' });
		chat.enqueue(
			`${team_header('m9', 'result', 'the system')}\nKeep this visible.`,
		);
		await until(() => chat.messages.length === 2);

		const ui = await testRender(App, {
			width,
			height: 36,
			props: {
				conversation: chat,
				mode: 'Offline fixture',
				settings: new Settings(),
			},
		});

		try {
			const closed = await ui.waitForFrame((s) =>
				s.includes('Keep this visible.'),
			);

			expect(closed).toContain('▸ Result from agent a');
			expect(closed).toContain('▸ Result from agent c');
			expect(closed).toContain('Which file?');
			expect(closed).not.toContain('More.');
			await click_delivery(ui, closed, 'Result from agent a');
			const first = await ui.waitForFrame((s) => s.includes('More.'));
			expect(first).not.toContain('Last.');
			expect(first).toContain('Which file?');
		} finally {
			await ui.dispose();
			team.dispose();
			chat.dispose();
		}
	});

	test(`peer mail opens as plain text at ${width} columns`, async () => {
		const inbox = new PeerInbox(() => 'here');

		for (const name of ['Ada', 'Rex'])
			inbox.receive({
				from: { name, id: 'one' },
				to: 'here',
				text: '::check\n<fake>',
			});

		const ui = await testRender(NoticeBox, {
			width,
			height: 14,
			props: { peer: inbox.notice, theme: themes[0] },
		});

		try {
			const closed = await ui.waitForFrame((s) =>
				s.includes('2 unread peer messages'),
			);

			expect(closed).not.toContain('::check');
			await click_delivery(ui, closed, 'unread peer');

			const open = await ui.waitForFrame((s) =>
				s.includes('::check'),
			);

			expect(open).toContain('▾ 2 unread peer messages');
			expect(open).toContain('Ada');
			expect(open).toContain('Rex');
		} finally {
			await ui.dispose();
		}
	});
}
