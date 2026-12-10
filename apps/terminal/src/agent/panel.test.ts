import {
	Conversation,
	type ChatModel,
	type ConversationOptions,
} from '@svarness/core';
import { default_auth_path } from '@svarness/model/auth-file';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import App from '../app.svelte';
import {
	bind_team,
	start_extensions,
	team_of,
} from '../extensions/index.ts';
import { retry_frame_waits } from '../test-frames.ts';

// A model that answers as `name`, and ends each reply when released.
function agent_model(name: string) {
	const ends: (() => void)[] = [];

	const model: ChatModel = {
		reply(input) {
			input.on_event({ type: 'text', delta: `${name} says hi` });

			return new Promise<void>((resolve, reject) => {
				ends.push(resolve);
				input.signal.addEventListener('abort', () =>
					reject(input.signal.reason),
				);
			});
		},
	};

	return { model, release: () => ends.shift()?.() };
}

const writer: ConversationOptions['writer'] = {
	resolve: async (path) => ({ path, review: false }),
	snapshot: async () => null,
	write: async () => 'applied',
	remove: async () => 'applied',
};

async function mount(width: number) {
	const models = new Map([
		['fixer', agent_model('fixer')],
		['docs', agent_model('docs')],
	]);

	const coordinator = new Conversation({
		model: { reply: async () => {} },
		writer,
	});

	const slots = start_extensions({
		auth_path: default_auth_path(),
		cwd: '',
	});

	bind_team(slots, {
		parent: { model: { reply: async () => {} }, writer },
		mode: () => 'auto',
		model_for: ({ name }) => models.get(name!)!.model,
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

	return { ui, team: team_of(slots)!, coordinator, models };
}

test('the panel lists agents; Down, Enter opens one, a message goes to it, Esc returns', async () => {
	const { ui, team, coordinator, models } = await mount(96);

	try {
		team.spawn({ name: 'fixer', task: 'fix it' });
		team.spawn({ name: 'docs', task: 'write docs' });
		team.post('fixer', { kind: 'status', text: 'reading the tests' });

		const listed = await ui.waitForFrame(
			(s) => s.includes('Agents') && s.includes('reading the tests'),
		);

		expect(listed).toContain('fixer · running');
		expect(listed).toContain('docs · running');
		expect(listed).toContain('↓ agents');

		ui.mockInput.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› fixer'));
		ui.mockInput.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› docs'));
		ui.mockInput.pressEnter();

		const viewing = await ui.waitForFrame(
			(s) =>
				s.includes('Agent docs · running · Esc returns') &&
				s.includes('write docs') &&
				s.includes('docs says hi'),
		);

		expect(viewing).toContain('To agent docs · running');
		expect(viewing).toContain('● docs');

		await ui.mockInput.typeText('and the readme');
		ui.mockInput.pressEnter();
		await until(
			() => team.agent('docs')!.conversation.queue.items.length === 1,
		);
		expect(coordinator.messages).toEqual([]);

		models.get('docs')!.release();
		ui.mockInput.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Esc returns'));
	} finally {
		await ui.dispose();
		team.dispose();
		coordinator.dispose();
	}
});

test('a narrow panel keeps the name and status; x stops the selected agent', async () => {
	const { ui, team, coordinator } = await mount(40);

	try {
		team.spawn({ name: 'fixer', task: 'fix it' });
		await ui.waitForFrame((s) => s.includes('fixer · running'));

		ui.mockInput.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› fixer'));
		await ui.mockInput.typeText('x');
		await until(() => team.agent('fixer')!.status === 'stopped');
		// The row stays until the user's next message.
		await ui.waitForFrame((s) => s.includes('fixer · stopped'));

		await ui.mockInput.typeText('next');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => !s.includes('fixer · stopped'));
	} finally {
		await ui.dispose();
		team.dispose();
		coordinator.dispose();
	}
});
