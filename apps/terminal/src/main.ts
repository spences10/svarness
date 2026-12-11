import { parse_launch, usage } from '@svarness/app/args';
import { create_demo } from '@svarness/app/demo';
import { until_stopped } from '@svarness/app/reload';
import { set_link_root } from '@svarness/app/transcript/link-href';
import { route_warnings } from '@svarness/app/warnings';
import { realpath } from 'node:fs/promises';
import {
	type Cover,
	draw_cover,
	open_app,
	type OpenApp,
} from './open-app.ts';

// The app runs until the reader closes it: /reload stops the one it is in and
// builds the next one in the same terminal, reopening the session it was in.
async function main() {
	const launch = parse_launch(
		process.argv.slice(2),
		process.env.INIT_CWD || process.cwd(),
	);

	if (launch.kind === 'help') return console.log(usage);

	if (launch.kind === 'eval')
		return (await import('@svarness/eval/command')).eval_main(
			launch.args,
			process.env.INIT_CWD || process.cwd(),
		);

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
		set_link_root(cwd);

		let renderer: OpenApp['renderer'] | undefined;
		// The session the last app was in, for /reload to open again.
		let resume: string | undefined;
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

			// The reader closed the app, or /reload asked for a new one.
			const stop = await until_stopped(renderer);

			resume = app.session();

			await app.close();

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
