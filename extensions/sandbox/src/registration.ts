import type { ExtensionApi } from '@svarness/domain/extension-api';
import { clean_sandboxes } from './clean.ts';
import { sandbox_command, sandbox_command_info } from './commands.ts';
import { sandbox_keys_path } from './setup/keys.ts';
import {
	SandboxSetup,
	type SandboxSession,
} from './setup/session.ts';

export function sandbox_registration(
	api: ExtensionApi,
	options?: SandboxSession & { live: () => ReadonlySet<string> },
) {
	const setup =
		options &&
		new SandboxSetup({
			...options,
			cwd: api.cwd,
			file: api.helpers.private_file(
				sandbox_keys_path(api.config_dir),
			),
		});

	api.register_command({
		...sandbox_command_info,
		run: (args, { ui, signal }) =>
			sandbox_command(args, setup, ui.panel.bind(ui), signal),
	});

	if (!setup || !options) return;
	setup.live = options.live;
	setup.registered_providers = () => api.sandbox_providers();

	api.on('ready', async ({ ui, signal }) => {
		const session = setup.session();

		if (signal.aborted) return;
		setup.probes.soon();

		if (!session || !setup.prompt_left_over()) return;

		const found = await setup
			.left_over(session)
			.catch(() => undefined);

		if (!found?.sandboxes.length) return;

		const result = await clean_sandboxes(
			setup,
			ui.panel.bind(ui),
			signal,
			{
				session,
				found,
			},
		);

		if (result && !signal.aborted && setup.session() === session)
			ui.notify(result);
	});

	return {
		probes: setup.probes,
		workspaces: setup.places(),
		time_of: (agent: string) => setup.time_of(agent),
	};
}
