import { pin_layout } from '@svarness/app/widgets/pins';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	ci_timings,
	pixel_art,
	koi,
	orbit,
	suite_breakdown,
} from './capture-views.ts';
import type { ScriptedReply } from './capture.ts';
import { team_of } from './src/extensions/index.ts';
import { frame_with } from './src/test/frames.ts';

type ReelTurn = {
	prompt: string;
	play: (reply: ScriptedReply) => Promise<void>;
};

export const scenes = [
	{
		name: 'extensions',
		turns: [
			{
				prompt:
					'Build a /review command that lists changed files in this project.',
				play: review_command,
			},
			{ prompt: 'Just the staged files, please.', play: staged_only },
			{
				prompt: 'How do I try it?',
				play: async ({ stream }) => {
					await stream(
						'Check the diff first. Then run `/reload` and `/review`.\n\n',
					);
					await stream(
						'Stage another file and run `/review` again. The list will include it.',
					);
				},
			},
		],
	},
	{
		name: 'art',
		turns: [
			{
				prompt:
					'no, you add a load of stuff on the screen for me to look at please',
				play: pixel_art,
			},
			{ prompt: 'How about a koi pond?', play: koi },
			{ prompt: 'Now a satellite tracker.', play: orbit },
		],
	},
	{
		name: 'workflows',
		turns: [
			{
				prompt:
					'Did the rename pass with and without a second agent?',
				play: async ({ stream }) => {
					await stream(
						'Same TypeScript rename. Same checks. One run each.\n\n',
					);
					await stream(
						'Solo :status[Passed](kind=success)  With reviewer :status[Passed](kind=success)',
					);
				},
			},
			{
				prompt: 'Compare what we spent and how long it took.',
				play: compare_review,
			},
			{
				prompt: 'So should I drop the reviewer?',
				play: async ({ stream }) => {
					await stream(
						'For this rename, yes. Solo finished 4.6 seconds sooner with the same checks passing.\n\n',
					);
					await stream(
						'For the project? Try more tasks first. One rename tells us little about a risky change.',
					);
				},
			},
		],
	},
	{
		name: 'showreel',
		turns: [
			{ prompt: 'Reproduce the cart failure.', play: reproduce },
			{
				prompt: 'Why does it only fail when empty?',
				play: async ({ stream }) => {
					await stream(
						'Without a starting value, `reduce` takes the first price as the total. An empty cart has no first price, so it throws.',
					);
				},
			},
			{
				prompt: 'Show me the file, fix it and rerun the tests.',
				play: cart_edit,
			},
		],
	},
	{
		name: 'components',
		turns: [
			{ prompt: 'Can we ship checkout today?', play: release_report },
			{ prompt: 'Show me the failing test.', play: preview_test },
			{
				prompt: 'What should I tell the release team?',
				play: async ({ stream }) => {
					await stream(
						':status[Release blocked](kind=danger) 47 of 48 tests passed.\n\n',
					);
					await stream(
						'The empty cart should return zero. Fix the total and rerun checkout before shipping.',
					);
				},
			},
		],
	},
	{
		name: 'views',
		turns: [
			{ prompt: 'Why did CI take twice as long?', play: ci_timings },
			{
				prompt: 'Break down the checkout suite.',
				play: suite_breakdown,
			},
			{
				prompt: 'Which test do I investigate first?',
				play: async ({ stream }) => {
					await stream(
						'*Payment retry.* It went from 8s to 68s. That explains all 60 extra seconds in checkout.\n\n',
					);
					await stream(
						'Check the retry log for a one-minute timeout.',
					);
				},
			},
		],
	},
	{
		name: 'agents',
		turns: [
			{
				prompt: 'Investigate the checkout failure.',
				play: agent_reports,
			},
			{
				prompt: 'Which part did each agent verify?',
				play: async ({ stream }) => {
					await stream(
						'*Review* found the missing starting value in `reduce`.\n\n',
					);
					await stream(
						'*Tests* reproduced the empty cart failure. The two-item cart still passes.',
					);
				},
			},
			{
				prompt: 'Give me the patch to try.',
				play: async ({ stream }) => {
					await stream(
						'```js\nprices.reduce((sum, n) => sum + n, 0)\n```\n\n',
					);
					await stream(
						'Start at zero and rerun both tests before merging.',
					);
				},
			},
		],
	},
] satisfies { name: string; turns: ReelTurn[] }[];

const cart_tests = `import assert from 'node:assert/strict';
import test from 'node:test';
import { total } from './total.mjs';

test('two items', () => {
  assert.equal(total([25, 75]), 100);
});

test('empty cart', () => {
  assert.equal(total([]), 0);
});
`;

const review_path = '.svarness/extensions/review.mjs';

async function review_command({
	input,
	stream,
	hold,
	click,
}: ScriptedReply) {
	assert.ok(input.on_change);
	await stream('I’ll add a project extension for tracked files.\n\n');
	await input.on_change({
		path: review_path,
		contents: `import { execFileSync } from 'node:child_process';

export default function (api) {
  api.register_command({
    name: 'review',
    description: 'List changed files',
    run() {
      const files = execFileSync('git',
        ['diff', '--name-only', 'HEAD'],
        { cwd: api.cwd, encoding: 'utf8' });
      return files.trim() || 'No changes';
    },
  });
}
`,
	});
	await hold(16);
	await stream(
		'This lists staged and unstaged changes to tracked files.',
	);
	await hold(14);
	await click('review.mjs', 'register_command');
	await hold(65);
	await click('▾ Created', '▸ Created');
}

async function staged_only({
	input,
	tools,
	hold,
	stream,
	click,
}: ScriptedReply) {
	assert.ok(input.on_change);
	await tools.read(review_path, input.signal);
	await input.on_change({
		path: review_path,
		edits: [
			{
				old_text: 'List changed files',
				new_text: 'List staged files',
			},
			{
				old_text: "'--name-only', 'HEAD'",
				new_text: "'--cached', '--name-only'",
			},
		],
	});
	await hold(18);
	await stream(
		'Now `/review` shows only files staged for the next commit.',
	);
	await click('▸ Edited .svarness/extensions', '▾ Edited');
}

async function compare_review({
	input,
	stream,
	hold,
}: ScriptedReply) {
	for (const block of [
		':::chart(type=bar, title="Cost per pass · US cents")\n- With review: 1.91\n- Solo: 0.22\n:::',
		':::chart(type=bar, title="Time · seconds")\n- With review: 11.7\n- Solo: 7.1\n:::',
	]) {
		input.on_event({ type: 'text', delta: `${block}\n\n` });
		await hold(22);
	}

	await stream(
		':status[Both passed](kind=success) Solo cost *88% less*.\n\n',
	);
}

const cart_file = 'total.mjs';
const old_text = '    (sum, n) => sum + n';

const tests = {
	command: 'node --test total.test.mjs',
	timeout_seconds: 10,
};

async function reproduce({
	input,
	cwd,
	hold,
	stream,
}: ScriptedReply) {
	await writeFile(
		join(cwd, cart_file),
		`export function total(prices) {
  return prices.reduce(
${old_text}
  );
}
`,
	);
	await writeFile(join(cwd, 'total.test.mjs'), cart_tests);

	assert.ok(input.on_command);
	const failure = await input.on_command(tests);
	assert.equal(failure.is_error, true);
	assert.match(failure.text, /✖ empty cart/);
	await hold(18);
	await stream(
		'The two-item test passes. `total([])` throws instead of returning zero.',
	);
}

async function cart_edit({
	input,
	stream,
	ui,
	hold,
	tools,
	click,
}: ScriptedReply) {
	assert.ok(input.on_command && input.on_change && input.widgets);
	await input.widgets.watch('file', { path: cart_file });
	await hold(16);
	const strip = pin_layout(ui.renderer.width) === 'strip';

	if (!strip) await click('pin ^P', '^X unpin');
	await hold(16);
	await tools.read(cart_file, input.signal);
	await input.on_change({
		path: cart_file,
		old_text,
		new_text: old_text + ', 0',
	});
	await frame_with(ui, 'sum + n, 0');
	await hold(20);

	if (strip) await click('pin ^P', '^X unpin');
	const passed = await input.on_command(tests);
	assert.equal(passed.is_error, false);
	await hold(14);
	await stream(
		'Start the sum at zero. :status[2 passed](kind=success)',
	);
}

async function release_report({
	input,
	stream,
	hold,
	cwd,
}: ScriptedReply) {
	await writeFile(join(cwd, 'total.test.mjs'), cart_tests);
	await stream(
		'Build :status[Passed](kind=success)  Tests :status[Failed](kind=danger)  Coverage :status[Low](kind=warning)\n\n',
	);
	await hold(20);

	for (const block of [
		':::chart(type=bar, title="Line coverage (%)")\n- Catalog: 98\n- Payments: 91\n- Cart: 64\n:::',
		'::progress(value=47, max=48, label="Tests passed")',
		':::callout(kind=warning)\nRelease blocked: an empty cart throws instead of returning zero.\n:::',
	]) {
		input.on_event({ type: 'text', delta: `${block}\n\n` });
		await hold(23);
	}
}

async function preview_test({
	stream,
	hold,
	click,
	ui,
}: ScriptedReply) {
	await stream(
		'Open :file[total.test.mjs](path="total.test.mjs") · :key[Esc] closes the preview.',
	);
	await hold(15);
	await click('total.test.mjs', 'total([])');
	await hold(74);
	ui.mockInput.pressEscape();
	await ui.waitForFrame((frame) => !frame.includes('File preview'));
}

async function investigation_scope({
	actors,
	input,
	ui,
	hold,
}: ScriptedReply) {
	const answers = actors.slots.user
		.context(input.signal, 'capture')
		.ui.form([
			{
				title: 'Scope',
				question: 'Where should we look?',
				options: [{ label: 'Cart totals' }, { label: 'Payments' }],
			},
			{
				title: 'Checks',
				question: 'Which checks?',
				options: [
					{ label: 'Review and tests' },
					{ label: 'Review only' },
				],
			},
		]);

	for (const label of [
		'Where should we look?',
		'Which checks?',
		'Review answers',
	]) {
		await frame_with(ui, label);
		await hold(25);
		ui.mockInput.pressEnter();
	}

	assert.deepEqual(
		(await answers)?.map(({ picked }) => picked),
		[['Cart totals'], ['Review and tests']],
	);
}

async function agent_reports(reply: ScriptedReply) {
	const { input, stream, ui, hold, click, actors } = reply;
	await investigation_scope(reply);
	const team = team_of(actors.slots);
	assert.ok(
		team,
		'Pass the entry file of an agent extension to reels:capture.',
	);
	team.spawn({ name: 'review', task: 'Review the cart total' });
	team.spawn({ name: 'tests', task: 'Reproduce the failure' });
	team.post('review', { kind: 'status', text: 'Reading total.mjs' });
	team.post('tests', { kind: 'status', text: 'Running node --test' });
	await stream('Two agents are checking cart totals.\n\n');
	await click('2 running', '› review');
	await hold(26);
	ui.mockInput.pressEscape();
	await hold(6);

	for (const [name, result] of [
		['review', 'reduce has no starting value.'],
		['tests', 'Only the empty cart test fails.'],
	] as const) {
		actors[name].resolve(result);
		await ui.waitFor(() => actors.coordinator.queue.items.length > 0);
		assert.ok(input.steer?.().length);
		await hold(6);
		await click(`▸ Result from agent ${name}`, result);
		await hold(14);
	}

	await stream('Both agents point to the same line in `total.mjs`.');
}
