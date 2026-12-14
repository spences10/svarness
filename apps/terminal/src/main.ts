import { parse_launch, usage } from '@svarness/app/args';
import { create_demo } from '@svarness/app/demo';
import {
	until_stopped,
	type ReloadSession,
} from '@svarness/app/reload';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { set_link_root } from '@svarness/app/transcript/link-href';
import {
	route_warnings,
	warn_unused_guardrails,
} from '@svarness/app/warnings';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { realpath } from 'node:fs/promises';
import {
	draw_cover,
	open_app,
	type Cover,
	type OpenApp,
} from './open-app.ts';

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

// The app runs until the reader closes it: /reload stops the one it is in and
// builds the next one in the same terminal, reopening the session it was in.
async function main() {
	const launch = parse_launch(
		process.argv.slice(2),
		process.env.INIT_CWD || process.cwd(),
	);

	if (launch.kind === 'help') return console.log(usage);

	if (launch.kind === 'eval') return run_eval_command(launch.args);

	if (launch.kind === 'smoke')
		return (await import('./smoke.ts')).smoke();

	const demo =
		launch.kind === 'demo' ? await create_demo() : undefined;

	// The command-line choices of a live session.
	const flags = launch.kind === 'live' ? launch : undefined;

	try {
		const cwd = await realpath(flags?.cwd ?? demo!.cwd);

		// Checks and fixes the credential file's permissions on every start.
		const live = demo ? undefined : await import('@svarness/model');

		if (live) warn_unused_guardrails(live.default_auth_path(), cwd);
		set_link_root(cwd);

		let renderer: OpenApp['renderer'] | undefined;
		// The session the last app was in, for /reload to open again.
		let resume: ReloadSession | undefined;
		// What says the app is being built again, until it is.
		let cover: Cover | undefined;

		for (;;) {
			const app = await open_app({
				cwd,
				demo,
				live,
				flags,
				renderer,
				resume,
				cover,
			});

			renderer = app.renderer;
			cover = undefined;
			resume = undefined;

			// The reader closed the app, or /reload asked for a new one.
			const stop = await until_stopped(renderer);

			if (stop === 'reload') resume = app.session();

			try {
				await app.close();
			} catch (error) {
				if (!renderer.isDestroyed) renderer.destroy();
				throw error;
			}

			if (stop === 'closed') break;

			cover = await draw_cover(renderer);
		}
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
