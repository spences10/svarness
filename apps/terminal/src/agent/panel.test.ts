import {
	Conversation,
	type ChatModel,
	type ConversationOptions,
} from '@svarness/core';
import { default_auth_path } from '@svarness/model/auth-file';
import { until } from '@svarness/test-support';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import {
	bind_team,
	start_extensions,
	team_of,
} from '../extensions/index.ts';
import { retry_frame_waits } from '../test/frames.ts';

// A model that stays on its turn until the team stops it.
function agent_model(name: string): ChatModel {
	return {
		reply(input) {
			input.on_event({ type: 'text', delta: `${name} says hi` });

			return new Promise<void>((_, reject) => {
				input.signal.addEventListener('abort', () =>
					reject(input.signal.reason),
				);
			});
		},
	};
}

const writer: ConversationOptions['writer'] = {
	resolve: async (path) => ({ path }),
	snapshot: async () => null,
	write: async () => 'applied',
	remove: async () => 'applied',
};

async function mount(width: number) {
	const coordinator = new Conversation({
		model: { reply: async () => {} },
		writer,
		sources: [
			{
				name: 'privatepin',
				description: 'Test pin',
				args: {},
				start() {},
			},
		],
	});

	const slots = start_extensions({
		auth_path: default_auth_path(),
		cwd: '',
	});

	bind_team(slots, {
		parent: { model: { reply: async () => {} }, writer },
		model_for: ({ name }) => agent_model(name!),
		coordinator,
	});

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: coordinator,
				mode: 'Offline fixture',
				extensions: slots,
			},
		}),
	);

	return { ui, team: team_of(slots)!, coordinator };
}

for (const width of [40, 96]) {
	test(`the agent picker preserves each recipient's draft at ${width} columns`, async () => {
		const { ui, team, coordinator } = await mount(width);
		const keys = ui.mockInput;

		try {
			team.spawn({ name: 'fixer', task: 'fix it' });
			team.spawn({ name: 'docs', task: 'write docs' });
			await keys.typeText('main draft');

			const closed = await ui.waitForFrame(
				(s) => s.includes('2 running') && s.includes('main draft'),
			);

			expect(closed).not.toContain('fixer · running');
			const lines = closed.split('\n');

			const footer = lines.findIndex((line) =>
				line.includes('2 running'),
			);

			await ui.mockMouse.click(
				lines[footer].indexOf('2 running'),
				footer,
			);
			await ui.waitForFrame((s) => s.includes('› fixer'));
			team.post('fixer', {
				kind: 'status',
				text: 'reading tests before building',
			});

			const listed = await ui.waitForFrame((s) =>
				s.includes('building'),
			);

			expect(listed).toContain('Enter open');
			expect(listed).toContain('Esc cancel');
			// The picker floats over the app: the draft shows behind it.
			expect(listed).toContain('main draft');

			const heading = listed
				.split('\n')
				.findIndex((line) => line.includes('Agents'));

			expect(heading).toBeGreaterThan(0);
			expect(heading).toBeLessThan(12);
			keys.pressArrow('down');
			await ui.waitForFrame((s) => s.includes('› docs'));
			await keys.typeText('z');
			keys.pressEnter();

			const opened = await ui.waitForFrame((s) =>
				s.includes('docs says hi'),
			);

			expect(opened).not.toContain('main draft');
			expect(opened).not.toContain('To agent');

			const badge = ui
				.captureSpans()
				.lines.flatMap((line) => line.spans)
				.find((s) => s.text.trim() === 'docs');

			expect(badge?.bg.toInts()).toEqual(
				RGBA.fromHex(themes[0].accent).toInts(),
			);
			await keys.typeText('agent draft');
			keys.pressEscape();
			await ui.waitForFrame(
				(s) => s.includes('› docs') && s.includes('main draft'),
			);
			keys.pressEscape();
			await ui.waitForFrame(
				(s) => !s.includes('› docs') && s.includes('main draft'),
			);
			keys.pressEnter();
			await until(() =>
				coordinator.messages.some(
					(m) => m.role === 'user' && m.text === 'main draft',
				),
			);
			await keys.typeText('/agents docs');
			keys.pressEnter();
			await ui.waitForFrame(
				(s) =>
					s.includes('agent draft') && s.includes('docs says hi'),
			);
			keys.pressEnter();
			await until(
				() =>
					team.agent('docs')!.conversation.queue.items[0]?.text ===
					'agent draft',
			);
		} finally {
			await ui.dispose();
			team.dispose();
			coordinator.dispose();
		}
	});
}

test('an agent hides coordinator pins and refuses typed commands outside the picker', async () => {
	const { ui, team, coordinator } = await mount(120);
	const keys = ui.mockInput;

	try {
		team.spawn({ name: 'fixer', task: 'fix it' });
		coordinator.watch('privatepin');
		await ui.waitForFrame((s) => s.includes('privatepin'));
		await keys.typeText('/agents fixer');
		keys.pressEnter();

		const opened = await ui.waitForFrame((s) =>
			s.includes('fixer says hi'),
		);

		expect(opened).not.toContain('privatepin');
		keys.pressKey('x', { ctrl: true });
		await keys.typeText('/undo ');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Use /agents'));
		expect(coordinator.pinned).toHaveLength(1);
		keys.pressEscape();
		await ui.waitForFrame((s) => s.includes('› fixer'));
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => !s.includes('› fixer') && s.includes('privatepin'),
		);
		await keys.typeText('/undo');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Nothing to undo.'));
	} finally {
		await ui.dispose();
		team.dispose();
		coordinator.dispose();
	}
});

test('a narrow panel keeps the name and status; x stops the selected agent', async () => {
	const { ui, team, coordinator } = await mount(40);

	try {
		await ui.mockInput.typeText('/agents');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) => s.includes('No agents yet') && s.includes('Esc cancel'),
		);
		team.spawn({ name: 'fixer', task: 'fix it' });
		await ui.waitForFrame((s) => s.includes('› fixer · running'));
		await ui.mockInput.typeText('x');
		await until(() => team.agent('fixer')!.status === 'stopped');
		// The row stays until the user's next message.
		await ui.waitForFrame((s) => s.includes('fixer · stopped'));

		ui.mockInput.pressEscape();
		await ui.waitForFrame((s) => !s.includes('› fixer'));
		await ui.mockInput.typeText('next');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => !s.includes('fixer · stopped'));
	} finally {
		await ui.dispose();
		team.dispose();
		coordinator.dispose();
	}
});
