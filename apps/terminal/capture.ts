/// <reference lib="es2024.promise" />
// Regenerate the homepage tapes offline with the real terminal app.
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ReplyInput } from '@svarness/domain';
import { create_workspace_tools } from '@svarness/local';
import {
	reel_viewports,
	type ReelViewport,
} from '@svarness/presentation/reels';
import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtempDisposable,
	readFile,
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
		name: 'showreel',
		prompt: 'Greet people by name in greet.ts',
		play: greeting_edit,
	},
	{
		name: 'components',
		prompt: 'Where are views? Show test counts too.',
		play: reply_components,
	},
	{
		name: 'views',
		prompt: 'Plot the CI timings. What got slower?',
		play: ci_timings,
	},
	{
		name: 'agents',
		prompt: 'Have two agents check the greeting.',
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

async function greeting_edit(reply: ScriptedReply) {
	const { input, stream, ui, hold, cwd, tools } = reply;
	const path = 'greet.ts';
	const file = join(cwd, path);
	const old_text = 'return "Hello";';
	const new_text = 'return `Hello, ${name}!`;';
	await writeFile(
		file,
		`function greet(name: string) {\n  ${old_text}\n}\n`,
	);
	await stream(
		'`greet` ignores its `name` argument. I’ll use it in the greeting.\n\n',
	);
	await hold(7);
	await tools.read(path, input.signal);
	assert.ok(input.on_change);
	await input.on_change({ path, old_text, new_text });
	assert.ok((await readFile(file, 'utf8')).includes(new_text));
	await frame_with(ui, '▸ Edited greet.ts');
	await hold(10);
	await stream('Now `greet("Ada")` returns *Hello, Ada!*');
}

async function reply_components({
	input,
	stream,
	hold,
}: ScriptedReply) {
	await stream('The views live in one package:\n\n');

	const blocks = [
		':::tree(title="packages/views")\n- src/\n  - validate.ts\n  - index.ts\n- package.json',
		':::chart(type=bar, title="Tests per package")\n- core: 36\n- model: 28\n- views: 110',
		':::callout(kind=tip)\nRun the view tests after editing `validate.ts`.',
	];

	for (const block of blocks) {
		input.on_event({ type: 'text', delta: `${block}\n:::\n\n` });
		await hold(22);
	}
}

async function ci_timings({
	input,
	stream,
	hold,
	ui,
	cwd,
}: ScriptedReply) {
	const steps = [
		{ label: 'Install', value: 12, before: 14 },
		{ label: 'Lint', value: 8, before: 8 },
		{ label: 'Build', value: 24, before: 24 },
		{ label: 'Tests', value: 80, before: 32 },
	];

	await writeFile(join(cwd, 'ci.json'), JSON.stringify(steps));
	await stream('I compared the last two runs in `ci.json`.\n\n');
	await hold(10);
	assert.ok(input.views);

	const result = await input.views.create(
		'CI timings',
		`<Box gap={1}>
	<Chart title="Latest run · seconds" type="bar" rows={data} />
	<Box>
		<Text bold>Change since the last run</Text>
		{#each data as step (step.label)}
			{#if step.value !== step.before}
				<Text>{step.label}: {step.before}s → {step.value}s</Text>
			{/if}
		{/each}
	</Box>
</Box>`,
		"return JSON.parse(await tools.read({ path: 'ci.json' }));",
	);

	assert.match(result, /^Showing view/);
	await frame_with(ui, 'Tests: 32s');
	await hold(36);
	await stream('Tests took *48 seconds longer*.');
}

function offline_team(coordinator: Conversation, cwd: string) {
	const slots = start_extensions(
		{ cwd, auth_path: join(cwd, 'auth.json') },
		extensions.filter((extension) => extension.id === 'agents'),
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

	return { slots, review, tests, coordinator };
}

async function agent_reports(reply: ScriptedReply) {
	const { input, stream, ui, hold, click, actors } = reply;
	const team = team_of(actors.slots);
	assert.ok(team);
	team.spawn({ name: 'review', task: 'Check greet.ts' });
	team.spawn({ name: 'tests', task: 'Run the suite' });
	team.post('review', { kind: 'status', text: 'Checking greet.ts' });
	team.post('tests', { kind: 'status', text: 'Running pnpm test' });
	await stream(
		'I sent `review` to check the code and `tests` to run the suite.',
	);
	await click('2 running', '› review');
	await hold(20);
	ui.mockInput.pressEscape();
	await hold(6);

	for (const [name, result] of [
		['review', 'An empty name gives “Hello, !”'],
		['tests', 'Both tests pass. Both use names.'],
	] as const) {
		actors[name].resolve(result);
		await ui.waitFor(() => actors.coordinator.queue.items.length > 0);
		assert.ok(input.steer?.().length);
		await hold(6);
		await click(`▸ Result from agent ${name}`, result);
		await hold(14);
	}

	await stream('Add a test for an empty name before merging.');
}

async function record_scene(scene: Scene, viewport: ReelViewport) {
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'svarness-reel-'),
	);

	const project =
		scene.name === 'showreel' || scene.name === 'agents'
			? 'greeting'
			: 'svarness';

	const cwd = join(temp.path, project);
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
	});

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
			mode: 'Offline demo',
			extensions: actors.slots,
		},
	});

	const tape = capture_tape(ui, viewport);

	try {
		await tape.hold(7);

		for (const char of scene.prompt) {
			await ui.mockInput.typeText(char);
			await tape.hold(char === ' ' ? 2 : 1);
		}

		await tape.hold(9);
		ui.mockInput.pressEnter();
		const input = await start.promise;
		// The tape advances by ticks, not wall time. Omit elapsed seconds.
		chat.run_started_at = undefined;
		await tape.hold(9);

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
			await tape.hold(14);
			await tape.click('▸ Edited greet.ts', 'Hello, ${name}');
		}

		await tape.hold(66);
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
