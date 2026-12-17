import type {
	ExtensionApi,
	SandboxHost,
	SandboxManager,
} from 'svarness';
import { clean_sandboxes } from './clean.ts';
import { sandbox_command, sandbox_command_info } from './commands.ts';
import { image_report } from './probe/report.ts';
import { builtin_providers } from './providers/index.ts';
import { sandbox_keys_path } from './setup/keys.ts';
import { SandboxSetup } from './setup/session.ts';
import {
	parse_sandbox_images,
	parse_sandbox_settings,
} from './setup/settings.ts';

function create_manager(api: ExtensionApi, host: SandboxHost) {
	const setup = new SandboxSetup({
		cwd: api.cwd,
		file: api.helpers.private_file(sandbox_keys_path(api.config_dir)),
		helpers: api.helpers,
		builtins: builtin_providers((url, init) =>
			api.helpers.fetch_no_idle_timeout(url, init),
		),
		session: () => host.session(),
		sandbox: () => {
			const text = host.settings();

			return text && parse_sandbox_settings(text);
		},
		sandbox_prompt: () => host.prompt(),
		changed: () => host.changed(),
	});

	setup.live = () => host.live();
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

	return setup;
}

export default function sandbox_registration(api: ExtensionApi) {
	let setup: SandboxSetup | undefined;

	api.register_sandbox_manager((host): SandboxManager => {
		const manager = create_manager(api, host);
		setup = manager;

		return {
			workspaces: manager.places(),
			time_of: (agent) => manager.time_of(agent),
			validate_images: parse_sandbox_images,
			probe: () => manager.probes.soon(),
			report: () => [
				...(manager.probes.running ? ['Probing now…'] : []),
				...image_report(
					manager.settings()?.images ?? {},
					manager.probes.results,
				),
			],
		};
	});

	api.register_command({
		...sandbox_command_info,
		run: (args, { ui, signal }) =>
			sandbox_command(args, setup, ui.panel.bind(ui), signal),
	});
}
