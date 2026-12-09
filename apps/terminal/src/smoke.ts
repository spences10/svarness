// `svarness --smoke`: a check that an installed package works, without a
// terminal. Deliberately left out of --help. It runs tour steps 1, 3, 4, 5 and 10 of
// the offline demo through the real app in OpenTUI's test renderer
// (components, pins, thinking, an edit and its check, a model-written view compiled at run
// time), then builds the browser twin's client and a view frame. Prints an OK
// line per step and exits 0, or throws. Run it with SVARNESS_DB_PATH=:memory:
// to leave no database behind.
import { open_context } from '@svarness/context';
import { Conversation } from '@svarness/core';
import { create_local_sources, run_check } from '@svarness/local';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { build_client, stylesheet } from '@svarness/web/build';
import { build_view } from '@svarness/web/views';
import { testRender } from 'opentui-svelte';
import { VERSION } from 'svelte/compiler';
import App from './app.svelte';
import { create_demo, tour_view } from './demo.ts';
import { Settings } from './settings.svelte.ts';
import { view_cache } from './views.ts';
import { pinned_widgets_text } from '@svarness/view';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';

async function until(
	ready: () => boolean,
	what: string,
	ms = 30_000,
) {
	const end = Date.now() + ms;

	while (!ready()) {
		if (Date.now() > end) throw new Error(`Timed out: ${what}`);
		await sleep(20);
	}
}

// Tour steps 3 and 4: two pinned widgets, then streamed reasoning.
async function pins_and_thinking(
	chat: Conversation,
	ask: (text: string) => Promise<void>,
	shows: (...texts: string[]) => Promise<void>,
) {
	await ask('3');
	await shows(pinned_widgets_text);

	if (chat.pinned.length !== 2)
		throw new Error('The tour did not pin two widgets');
	console.log('OK step 3: two widgets pinned');

	await ask('4');
	await shows('Thinking');

	if (!chat.messages.at(-1)?.thinking?.text)
		throw new Error('The tour streamed no thinking');
	console.log('OK step 4: thinking streamed');
}

export async function smoke() {
	const demo = await create_demo();
	const db = open_database();

	try {
		const context = open_context(db).store('offline-demo', 'smoke');

		const chat = new Conversation({
			model: demo.model,
			writer: demo.tools.writer,
			checker: (argv, signal) => run_check(demo.cwd, argv, signal),
			check: () => demo.check,
			mode: 'auto',
			sources: create_local_sources({
				cwd: demo.cwd,
				read: demo.tools.read,
				check: () => demo.check,
			}),
			views: { run: demo.tools.view_script },
			context: () => context,
		});

		demo.bind(chat);

		const ui = await testRender(App, {
			width: 100,
			height: 80,
			props: {
				conversation: chat,
				settings: new Settings(open_settings(db), 'offline-demo'),
				mode: 'Offline demo',
				welcome: demo.welcome,
			},
		});

		let frame = '';

		const shows = async (...texts: string[]) => {
			const end = Date.now() + 30_000;

			for (;;) {
				try {
					frame = await ui.waitForFrame((f) =>
						texts.every((t) => f.includes(t)),
					);
					break;
				} catch (error) {
					if (Date.now() > end)
						throw new Error(`Timed out: ${texts.join(', ')}`, {
							cause: error,
						});
					await sleep(20);
				}
			}

			if (frame.includes('⚠')) throw new Error(frame);
		};

		let sent = 0;

		const ask = async (text: string) => {
			await ui.mockInput.typeText(text);
			ui.mockInput.pressEnter();
			sent++;
			await until(() => chat.messages.length === sent * 2, text);
			await until(() => chat.phase === 'idle', `${text} done`);
		};

		try {
			await shows('Welcome to the offline tour', 'SVARNESS');
			console.log(`OK svelte ${VERSION}, OpenTUI renders the app`);

			await ask('1');
			await shows('Tests per package', 'Tour workspace', 'Tip');
			console.log(
				'OK step 1: Markdown, callout, chart, tree, progress',
			);

			await pins_and_thinking(chat, ask, shows);

			await ask('5');
			await until(
				() => chat.messages.at(-1)?.check !== undefined,
				'check',
			);
			await shows('Edited greet.ts', 'Check passed');
			const fixed = await readFile(`${demo.cwd}/greet.ts`, 'utf8');

			if (!fixed.includes('Hello, ${name}!'))
				throw new Error('greet.ts was not edited');
			console.log('OK step 5: edit applied, check passed');

			await ask('10');
			await shows('workspace-files', 'files under 100 lines');
			console.log(`OK step 10: view compiled into ${view_cache()}`);
		} finally {
			ui.renderer.destroy();
			chat.dispose();
		}

		const client = await build_client();
		const css = await stylesheet();

		if (client.length < 1000 || !css.length)
			throw new Error('Client bundle is empty.');
		console.log(
			`OK web client: ${(client.length / 1024).toFixed(0)} KiB script, ${(css.length / 1024).toFixed(0)} KiB CSS`,
		);
		const view = await build_view(tour_view.template);

		if (!view.includes('svarness.frame-start'))
			throw new Error('View frame is missing its component.');
		console.log(
			`OK web view frame: ${(view.length / 1024).toFixed(0)} KiB`,
		);
	} finally {
		db.close();
		await demo.cleanup();
	}
}
