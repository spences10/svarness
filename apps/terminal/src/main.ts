import { createConversation, createHarness, type EditTarget } from '@sth/core';
import { describe_command, local_workspace } from '@sth/local';
import { render } from 'opentui-svelte';
import App from './App.svelte';
import { parse_launch, parse_target, usage } from './args';
import { create_demo } from './demo';

async function main() {
	const launch = parse_launch(process.argv.slice(2), process.env.INIT_CWD || process.cwd());
	if (launch.kind === 'help') { console.log(usage); return; }
	const demo = launch.kind === 'demo' ? await create_demo() : undefined;
	try {
		const cwd = launch.kind === 'live' ? launch.cwd : demo!.cwd;
		const model = demo?.model ?? (await import('@sth/model')).createLiveModel();
		const make_target = async (spec: { path: string; command: string[] }): Promise<EditTarget> => ({
			path: spec.path, command: describe_command(spec.command),
			harness: createHarness(model, await local_workspace(cwd, spec.path, spec.command)),
		});
		const initial = launch.kind === 'live' ? launch.target : demo;
		const conversation = createConversation(model, initial ? await make_target(initial) : undefined);
		try {
			const configure = async (spec: string) => conversation.setTarget(await make_target(parse_target(spec)));
			const { renderer } = await render(App, { props: { conversation, configure, mode: demo ? 'Offline demo' : 'OpenAI' } });
			if (!renderer.isDestroyed) await new Promise<void>(end => renderer.once('destroy', end));
			await renderer.closed;
		} finally { conversation.dispose(); }
	} finally { await demo?.cleanup(); }
}

try { await main(); }
catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
