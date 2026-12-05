import { createHarness } from '@sth/core';
import { describe_command, local_workspace } from '@sth/local';
import { render } from 'opentui-svelte';
import App from './App.svelte';
import { parse_launch, usage } from './args';
import { create_demo } from './demo';

async function main() {
	const launch = parse_launch(process.argv.slice(2), process.env.INIT_CWD || process.cwd());
	if (launch.kind === 'help') { console.log(usage); return; }
	const session = launch.kind === 'live'
		? { ...launch, model: (await import('@sth/model')).createLiveModel(), cleanup: () => {} }
		: await create_demo();
	try {
		const workspace = await local_workspace(session.cwd, session.path, session.command);
		const harness = createHarness(session.model, workspace);
		try {
			const mode = launch.kind === 'demo' ? 'Offline demo' : 'OpenAI';
			const { renderer } = await render(App, { props: {
				harness, path: session.path, mode, command: describe_command(session.command),
			} });
			if (!renderer.isDestroyed) await new Promise<void>(end => renderer.once('destroy', end));
			await renderer.closed;
		} finally { harness.dispose(); }
	} finally { await session.cleanup(); }
}

try { await main(); }
catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
