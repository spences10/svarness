/// <reference lib="es2024.promise" />
// Regenerate the homepage tapes offline with the real terminal app.
import { Settings } from '@svarness/app/settings/settings.svelte';
import { test_services } from '@svarness/app/test/services';
import { set_link_root } from '@svarness/app/transcript/link-href';
import { pin_layout } from '@svarness/app/widgets/pins';
import { ask_user_tool, Questions } from '@svarness/ask-user';
import { Conversation } from '@svarness/core';
import type { ReplyInput } from '@svarness/domain';
import {
	create_command_runner,
	create_local_sources,
	create_workspace_tools,
} from '@svarness/local';
import {
	reel_viewports,
	type ReelViewport,
} from '@svarness/presentation/reels';
import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtempDisposable,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { capture_tape } from './capture-tape.ts';
import App from './src/app.svelte';
import {
	bind_team,
	extensions,
	start_extensions,
	team_of,
} from './src/extensions/index.ts';
import { frame_with } from './src/test/frames.ts';

const scenes = [
	{
		name: 'workflows',
		prompt: 'Was a second agent worth it for this rename?',
		play: compare_review,
	},
	{
		name: 'showreel',
		prompt: 'Fix the empty cart failure. Run the tests.',
		play: cart_edit,
	},
	{
		name: 'components',
		prompt: 'Can we ship checkout today?',
		play: release_report,
	},
	{
		name: 'views',
		prompt: 'Why did CI take twice as long?',
		play: ci_timings,
	},
	{
		name: 'agents',
		prompt: 'Investigate the checkout failure.',
		play: agent_reports,
	},
] as const;

type Scene = (typeof scenes)[number];

type ScriptedReply = ReturnType<typeof capture_tape> & {
	ui: Awaited<ReturnType<typeof testRender>>;
	cwd: string;
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	input: ReplyInput;
	actors: ReturnType<typeof offline_team>;
	stream: (text: string) => Promise<void>;
};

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

// Keep the real exit code and test results, not timings or temp paths
// from the failure stack. The tape only samples completed commands.
function test_runner(cwd: string) {
	const runner = create_command_runner({ cwd });

	return {
		cwd,
		async run(...args: Parameters<typeof runner.run>) {
			const result = await runner.run(...args);

			const output = result.output
				.split('\n')
				.slice(0, 2)
				.map((line) => line.trim().replace(/ \([\d.]+ms\)$/, ''))
				.join('\n');

			return { ...result, output };
		},
	};
}

// Cross-file TypeScript rename, one attempt each. Fireworks reported
// $0.019145976 with a reviewer and $0.002234136 without one.
async function compare_review({
	input,
	stream,
	hold,
}: ScriptedReply) {
	await stream('Same rename. Same checks. One run each.\n\n');
	await hold(10);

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
	await hold(10);
	await stream('I’d skip review for this rename.');
}

async function cart_edit(reply: ScriptedReply) {
	const { input, stream, ui, hold, cwd, tools, click } = reply;
	const path = 'total.mjs';
	const old_text = '    (sum, n) => sum + n';
	const new_text = `${old_text}, 0`;
	await writeFile(
		join(cwd, path),
		`export function total(prices) {
  return prices.reduce(
${old_text}
  );
}
`,
	);
	await writeFile(join(cwd, 'total.test.mjs'), cart_tests);
	assert.ok(input.on_command && input.on_change && input.widgets);

	const tests = {
		command: 'node --test total.test.mjs',
		timeout_seconds: 10,
	};

	const failure = await input.on_command(tests);
	assert.equal(failure.is_error, true);
	assert.match(failure.text, /✖ empty cart/);
	await hold(18);
	await stream('An empty cart has no first price.\n\n');
	await input.widgets.watch('file', { path });
	await hold(16);
	// The compact pin only shows line one. Let the edit land in the
	// full widget before pinning it on narrow screens.
	const strip = pin_layout(ui.renderer.width) === 'strip';

	if (!strip) await click('pin ^P', '^X unpin');
	await hold(16);
	await tools.read(path, input.signal);
	await input.on_change({ path, old_text, new_text });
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
	click,
	ui,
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

	await stream(
		'Open :file[total.test.mjs](path="total.test.mjs") · :key[Esc] closes the preview.',
	);
	await hold(15);
	await click('total.test.mjs', 'total([])');
	await hold(44);
	ui.mockInput.pressEscape();
	await ui.waitForFrame((frame) => !frame.includes('File preview'));
}

async function ci_timings({
	input,
	stream,
	hold,
	ui,
	cwd,
}: ScriptedReply) {
	const runs = [
		{ Catalog: 12, Cart: 20, Checkout: 28 },
		{ Catalog: 12, Cart: 20, Checkout: 88 },
	];

	await writeFile(join(cwd, 'ci.json'), JSON.stringify(runs));
	await stream('I compared each test suite in `ci.json`.\n\n');
	await hold(15);
	assert.ok(input.views);

	const result = await input.views.create(
		'CI comparison',
		`<Box gap={1}>
	<Text bold>All suites: {data.before}s → {data.after}s</Text>
	<Chart title="Latest run · seconds" type="bar" rows={data.rows} />
	{#each data.rows as suite (suite.label)}
		{#if suite.value > suite.before}
			<Callout kind="warning" title={suite.label} text={suite.before + 's → ' + suite.value + 's (+' + (suite.value - suite.before) + 's)'} />
		{/if}
	{/each}
</Box>`,
		`const [prev, next] = JSON.parse(await tools.read({ path: 'ci.json' }));
const total = run => Object.values(run).reduce((a, b) => a + b, 0);
const rows = Object.entries(next).map(([label, value]) => ({label, value, before: prev[label]}));
return {before: total(prev), after: total(next), rows};`,
	);

	assert.match(result, /^Showing view/);
	await frame_with(ui, '28s → 88s');
	await hold(58);
	await stream('*Checkout* accounts for all 60 extra seconds. ');
	await hold(21);
	await stream('Catalog and Cart were unchanged.');
}

function offline_team(coordinator: Conversation, cwd: string) {
	const questions = new Questions();

	const slots = start_extensions(
		{ cwd, auth_path: join(cwd, 'auth.json'), questions },
		extensions.filter(
			({ id }) => id === 'agents' || id === 'ask-user',
		),
	);

	const review = Promise.withResolvers<string>();
	const tests = Promise.withResolvers<string>();
	bind_team(slots, {
		coordinator,
		parent: { model: { async reply() {} } },
		model_for: ({ name }) => ({
			async reply(input) {
				const result = name === 'review' ? review : tests;
				input.on_event({ type: 'text', delta: await result.promise });
			},
		}),
	});

	return { slots, review, tests, coordinator, questions };
}

async function investigation_scope({
	actors,
	input,
	ui,
	hold,
}: ScriptedReply) {
	const answers = ask_user_tool(actors.questions).run(
		{
			questions: [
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
			],
		},
		input.signal,
	);

	for (const label of [
		'Where should we look?',
		'Which checks?',
		'Review answers',
	]) {
		await frame_with(ui, label);
		await hold(25);
		ui.mockInput.pressEnter();
	}

	assert.match(
		(await answers).text,
		/Cart totals.*Review and tests/s,
	);
}

async function agent_reports(reply: ScriptedReply) {
	const { input, stream, ui, hold, click, actors } = reply;
	await investigation_scope(reply);
	const team = team_of(actors.slots);
	assert.ok(team);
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

	await stream(
		'Start `reduce` at zero and rerun both tests before merging.',
	);
}

async function type_prompt(
	ui: ScriptedReply['ui'],
	hold: ScriptedReply['hold'],
	text: string,
) {
	await hold(4);

	for (const [chunk] of text.matchAll(/.{1,3}/g)) {
		await ui.mockInput.typeText(chunk);
		await hold(1);
	}

	await hold(8);
	ui.mockInput.pressEnter();
}

async function record_scene(scene: Scene, viewport: ReelViewport) {
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'svarness-reel-'),
	);

	const cwd = join(temp.path, 'shop');
	await mkdir(cwd);
	const tools = await create_workspace_tools(cwd, { home: cwd });
	const start = Promise.withResolvers<ReplyInput>();
	const done = Promise.withResolvers<void>();

	const chat = new Conversation({
		model: {
			reply(input) {
				start.resolve(input);

				return done.promise;
			},
		},
		writer: tools.writer,
		views: { run: tools.view_script },
		sources: create_local_sources({ cwd, read: tools.read }),
		shell: test_runner(cwd),
	});

	const services = test_services({
		workspace: cwd,
		read_file: (path, signal = new AbortController().signal) =>
			tools.read(path, signal),
	});

	set_link_root(cwd);
	const settings = new Settings(undefined, cwd);
	settings.splash = 'still';
	settings.reduce_motion = 'on';
	const actors = offline_team(chat, cwd);

	await using ui = await testRender(App, {
		width: viewport.cols,
		height: viewport.rows,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			settings,
			cwd,
			mode: 'Sample shop',
			services,
			extensions: actors.slots,
		},
	});

	const tape = capture_tape(ui, viewport);

	try {
		await type_prompt(ui, tape.hold, scene.prompt);
		const input = await start.promise;
		// The tape advances by ticks, not wall time. Omit elapsed seconds.
		chat.run_started_at = undefined;
		await tape.hold(8);

		async function stream(text: string) {
			for (const [delta] of text.matchAll(/\S+\s*/g)) {
				input.on_event({ type: 'text', delta });
				await tape.hold(3);
			}
		}

		await scene.play({
			...tape,
			ui,
			input,
			stream,
			cwd,
			tools,
			actors,
		});
		done.resolve();
		await ui.waitFor(() => chat.phase === 'idle');

		if (scene.name === 'showreel') {
			// Shell commands produce a usage footer, but there was no model request.
			const reply = chat.messages.at(-1);

			if (reply) delete reply.telemetry;
			await frame_with(ui, '2 passed');
			await tape.hold(14);
			await tape.click('▸ Edited total.mjs', '@@');
		}

		await tape.hold(60);
		const json = tape.json();
		assert.ok(!json.includes(temp.path));

		return json;
	} finally {
		done.resolve();
		chat.dispose();
	}
}

const output = join(import.meta.dirname, '../reels/recordings');

await mkdir(output, { recursive: true });

for (const scene of scenes) {
	for (const viewport of Object.values(reel_viewports)) {
		const name = `${scene.name}-${viewport.shape}.json`;
		const tape = await record_scene(scene, viewport);
		await writeFile(join(output, name), tape);
		console.log(name, Buffer.byteLength(tape), 'bytes');
	}
}
