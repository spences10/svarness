import type { ExtensionApi } from '@svarness/domain/extension-api';
import { clean_sandboxes } from './clean.ts';
import { sandbox_command, sandbox_command_info } from './commands.ts';
import type { SandboxSetup } from './setup/session.ts';

export function sandbox_registration(
	setup: SandboxSetup | undefined,
) {
	return (api: ExtensionApi) => {
		api.register_command({
			...sandbox_command_info,
			run: (args, { ui, signal }) =>
				sandbox_command(args, setup, ui.panel.bind(ui), signal),
		});

		if (!setup) return;

		api.on('ready', async ({ ui, signal }) => {
			const session = setup.session();

			if (signal.aborted) return;
			setup.probes.soon();

			if (!session || !setup.prompt_left_over()) return;

			// A provider we cannot reach now is reported by /sandbox clean.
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
	};
}
