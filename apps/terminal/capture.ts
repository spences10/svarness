import { local_sources } from '@svarness/app/local-ports';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { test_services } from '@svarness/app/test/services';
import { file_previews } from '@svarness/app/transcript/file-preview';
import { set_link_root } from '@svarness/app/transcript/link-href';
import { Conversation } from '@svarness/core';
import type { ReplyInput } from '@svarness/domain';
import {
	create_command_runner,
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
import { join, resolve } from 'node:path';
import { testRender } from 'opentui-svelte';
import { scenes } from './capture/scenes.ts';
import { capture_tape } from './capture/tape.ts';
import App from './src/app.svelte';
import { start_extensions } from './src/extensions/index.ts';
import { frame_with } from './src/test/frames.ts';

type Scene = (typeof scenes)[number];

export type ScriptedReply = ReturnType<typeof capture_tape> & {
	ui: Awaited<ReturnType<typeof testRender>>;
	cwd: string;
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	input: ReplyInput;
	actors: ReturnType<typeof offline_team>;
	stream: (text: string) => Promise<void>;
};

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

function offline_team(coordinator: Conversation, cwd: string) {
	const slots = start_extensions({
		cwd,
		auth_path: join(cwd, 'auth.json'),
		extension_files: process.argv
			.slice(2)
			.map((file) => resolve(file)),
	});

	slots.user.found.session = () => ({
		id: 'demo',
		workspace: cwd,
		signal: slots.user.found.signal,
		reason: 'new',
	});

	const review = Promise.withResolvers<string>();
	const tests = Promise.withResolvers<string>();
	slots.user.found.start_conversations = (scopes, excluded) =>
		scopes.bind({
			excluded,
			coordinator,
			parent: { model: { async reply() {} } },
			model_for: ({ name }) => ({
				async reply(input) {
					const post = input.extra_tools?.find(
						(tool) => tool.name === 'post',
					);

					assert.ok(post, 'The child needs a status tool.');
					await post.run(
						{
							kind: 'status',
							text:
								name === 'review'
									? 'Reading total.mjs'
									: 'Running node --test',
						},
						input.signal,
					);
					const result = name === 'review' ? review : tests;
					input.on_event({
						type: 'text',
						delta: await result.promise,
					});
				},
			}),
		});

	return { slots, review, tests, coordinator };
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

async function play_turn(
	turn: Scene['turns'][number],
	context: Omit<ScriptedReply, 'stream'>,
) {
	async function stream(text: string) {
		for (const [delta] of text.matchAll(/\S+\s*/g)) {
			context.input.on_event({ type: 'text', delta });
			await context.hold(4);
		}
	}

	await turn.play({ ...context, stream });
}

async function record_scene(scene: Scene, viewport: ReelViewport) {
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'svarness-reel-'),
	);

	const cwd = join(temp.path, 'shop');
	await mkdir(cwd);
	const tools = await create_workspace_tools(cwd, { home: cwd });
	let respond: (input: ReplyInput) => Promise<void>;

	const chat = new Conversation({
		model: {
			reply: (input) => respond(input),
		},
		writer: tools.writer,
		views: { run: tools.view_script },
		sources: local_sources(cwd, tools),
		shell: test_runner(cwd),
	});

	const services = test_services({
		workspace: cwd,
		...file_previews(tools),
	});

	set_link_root(cwd);
	const settings = new Settings(undefined, cwd);
	settings.splash = 'still';
	settings.reduce_motion = 'on';
	const actors = offline_team(chat, cwd);
	await actors.slots.user.ready;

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
	const context = { ...tape, ui, cwd, tools, actors };

	try {
		for (const turn of scene.turns) {
			const start = Promise.withResolvers<ReplyInput>();
			const done = Promise.withResolvers<void>();

			respond = (input) => {
				start.resolve(input);

				return done.promise;
			};

			await type_prompt(ui, tape.hold, turn.prompt);
			const input = await start.promise;
			chat.run_started_at = undefined;
			await tape.hold(8);

			try {
				await play_turn(turn, { ...context, input });
			} finally {
				done.resolve();
			}

			await ui.waitFor(() => chat.phase === 'idle');

			const reply = chat.messages.at(-1);

			if (reply) delete reply.telemetry;
			await tape.hold(40);
		}

		if (scene.name === 'showreel') {
			await frame_with(ui, '2 passed');
			await tape.hold(14);
			await tape.click('▸ Edited total.mjs', '@@');
			ui.mockInput.pressKey('END', { ctrl: true });
			await frame_with(ui, '2 passed');
		}

		await tape.hold(80);
		const json = tape.json();
		assert.ok(!json.includes(temp.path));

		return json;
	} finally {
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
