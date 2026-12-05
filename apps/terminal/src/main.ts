import { Conversation } from '@sth/core';
import {
	create_workspace_tools,
	describe_command,
	run_check,
} from '@sth/local';
import { open_store } from '@sth/storage';
import { realpath } from 'node:fs/promises';
import { render } from 'opentui-svelte';
import App from './App.svelte';
import { parse_launch, usage } from './args';
import { create_demo } from './demo';
import { bind_session_services } from './session-services.svelte';
import { Settings } from './settings.svelte';

async function main() {
	const launch = parse_launch(
		process.argv.slice(2),
		process.env.INIT_CWD || process.cwd(),
	);
	if (launch.kind === 'help') {
		console.log(usage);
		return;
	}
	const demo =
		launch.kind === 'demo' ? await create_demo() : undefined;
	try {
		const cwd = await realpath(
			launch.kind === 'live' ? launch.cwd : demo!.cwd,
		);
		const tools = demo?.tools ?? (await create_workspace_tools(cwd));
		const store = open_store();
		const workspace = demo ? 'offline-demo' : cwd;
		const settings = new Settings(store, workspace);
		const check = launch.kind === 'live' ? launch.check : demo!.check;
		if (check) settings.set('check', describe_command(check));
		const model =
			demo?.model ??
			(await import('@sth/model')).createLiveModel(
				tools,
				() => settings.model || undefined,
			);
		const conversation = new Conversation({
			model,
			writer: tools.writer,
			checker: (argv, signal) => run_check(cwd, argv, signal),
			mode:
				launch.kind === 'live' && launch.ask
					? 'ask'
					: settings.edit_mode,
			check: () => settings.check_argv,
		});
		try {
			const session = bind_session_services(
				conversation,
				store,
				workspace,
				tools,
			);
			try {
				const { renderer } = await render(App, {
					props: {
						conversation,
						services: session.services,
						settings,
						mode: demo ? 'Offline demo' : 'OpenAI',
					},
				});
				if (!renderer.isDestroyed)
					await new Promise<void>((end) =>
						renderer.once('destroy', end),
					);
				await renderer.closed;
			} finally {
				session.dispose();
			}
		} finally {
			conversation.dispose();
			store.close();
		}
	} finally {
		await demo?.cleanup();
	}
}

try {
	await main();
} catch (error) {
	console.error(
		error instanceof Error ? error.message : String(error),
	);
	process.exitCode = 1;
}
