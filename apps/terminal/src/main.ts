import { parse_launch, usage } from '@svarness/app/args';
import { create_demo } from '@svarness/app/demo';
import {
	until_stopped,
	type ReloadSession,
} from '@svarness/app/reload';
import { list_models } from '@svarness/app/settings/launch-model';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { set_link_root } from '@svarness/app/transcript/link-href';
import { route_warnings } from '@svarness/app/warnings';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { realpath } from 'node:fs/promises';
import {
	draw_cover,
	open_app,
	open_runtime,
	type Cover,
	type OpenApp,
	type OpenInput,
} from './open-app.ts';
import { print_reply, prompt_input } from './print.ts';
import { version } from './version.ts';

// `svarness eval`: no UI. The Project trust setting decides for a folder
// nothing else has.
async function run_eval_command(args: string[]) {
	const cwd = process.env.INIT_CWD || process.cwd();
	using db = open_database();

	const settings = new Settings(
		open_settings(db),
		await realpath(cwd),
	);

	return (await import('@svarness/eval/command')).eval_main(
		args,
		cwd,
		settings.project_trust,
	);
}

async function show_models() {
	const live = await import('@svarness/model');
	const access = await live.open_model_access();

	try {
		console.log(list_models(access).join('\n'));
	} finally {
		await access.close();
	}
}

// /reload reopens the current session, not the original command line.
async function interactive(input: OpenInput) {
	let renderer: OpenApp['renderer'] | undefined;
	let resume: ReloadSession | undefined;
	let cover: Cover | undefined;

	for (;;) {
		const app = await open_app({ ...input, renderer, resume, cover });
		renderer = app.renderer;
		const stop = await until_stopped(renderer);
		const session = app.session();

		try {
			await app.close();
		} catch (error) {
			if (!renderer.isDestroyed) renderer.destroy();
			throw error;
		}

		if (stop === 'closed') {
			if (session.resumable) {
				const workspace =
					input.cwd === (await realpath(process.cwd()))
						? ''
						: ` --workspace '${input.cwd.replaceAll("'", "'\\''")}'`;

				console.log(
					`Resume this session with:\nsvarness --resume ${session.id}${workspace}`,
				);
			}

			return;
		}

		resume = session;
		cover = await draw_cover(renderer);
	}
}

async function main() {
	const launch = parse_launch(
		process.argv.slice(2),
		process.env.INIT_CWD || process.cwd(),
	);

	if (launch.kind === 'help') return console.log(usage);

	if (launch.kind === 'version') return console.log(version);

	if (launch.kind === 'list-models') return show_models();

	if (launch.kind === 'eval') return run_eval_command(launch.args);

	if (launch.kind === 'packages') {
		const { run_package_command } =
			await import('@svarness/app/extensions/packages');

		return console.log(await run_package_command(launch));
	}

	if (launch.kind === 'smoke')
		return (await import('./smoke.ts')).smoke();

	const demo =
		launch.kind === 'demo' ? await create_demo() : undefined;

	const flags =
		launch.kind === 'live' ? await prompt_input(launch) : undefined;

	using memory = flags?.no_session
		? open_database(':memory:')
		: undefined;

	try {
		const cwd = await realpath(flags?.cwd ?? demo!.cwd);
		const live = demo ? undefined : await import('@svarness/model');
		set_link_root(cwd);
		const input = { cwd, demo, live, flags, memory };

		if (!flags?.print) return await interactive(input);

		const app = await open_runtime(input);
		let output: string;

		try {
			output = await print_reply(app.props, flags);
		} finally {
			await app.close();
		}

		console.log(output);
	} finally {
		await demo?.cleanup();
	}
}

// Stderr must not paint over the screen the renderer owns.
route_warnings();

try {
	await main();
} catch (error) {
	console.error(
		error instanceof Error ? error.message : String(error),
	);
	process.exitCode = 1;
}
