import type {
	ExtensionContext,
	HarnessApi,
	SandboxHost,
	SandboxManager,
} from 'svarness';
import { clean_sandboxes } from './clean.ts';
import { sandbox_command, sandbox_command_info } from './commands.ts';
import type { GitHelpers } from './git.ts';
import { image_report } from './probe/report.ts';
import { builtin_providers } from './providers/index.ts';
import { sandbox_keys_path } from './setup/keys.ts';
import {
	register_preferences,
	type PreferenceApi,
} from './setup/preferences.ts';
import { SandboxSetup } from './setup/session.ts';
import {
	parse_sandbox_images,
	parse_sandbox_settings,
} from './setup/settings.ts';

export type Ready = (context: {
	signal: AbortSignal;
	ui: Pick<ExtensionContext['ui'], 'panel' | 'notify'>;
}) => Promise<void>;

type SandboxApi = Pick<
	HarnessApi,
	| 'cwd'
	| 'config_dir'
	| 'interactive'
	| 'settings_groups'
	| 'register_command'
	| 'register_sandbox_manager'
	| 'sandbox_providers'
> &
	PreferenceApi & {
		helpers: GitHelpers &
			Pick<
				HarnessApi['helpers'],
				'private_file' | 'fetch_no_idle_timeout'
			>;
		on(event: 'ready', handler: Ready): void;
	};

type Preferences = ReturnType<typeof register_preferences>;

function create_manager(
	api: SandboxApi,
	host: SandboxHost,
	preferences: () => Preferences | undefined,
) {
	const setup = new SandboxSetup({
		cwd: api.cwd,
		file: api.helpers.private_file(
			sandbox_keys_path(api.config_dir),
			{
				redact: [['keys', '*']],
			},
		),
		helpers: api.helpers,
		builtins: builtin_providers((url, init) =>
			api.helpers.fetch_no_idle_timeout(url, init),
		),
		session: () => host.session(),
		sandbox: () => {
			const text = preferences()?.settings() ?? host.settings();

			return text && parse_sandbox_settings(text);
		},
		changed: () => {
			host.changed();
			preferences()?.changed();
		},
	});

	setup.live = () => host.live();
	setup.registered_providers = () => api.sandbox_providers();

	api.on('ready', async ({ ui, signal }) => {
		const session = setup.session();

		if (signal.aborted) return;

		const current = preferences();
		if (current?.settings().probe !== 'off') setup.probes.soon();

		if (!session) return;

		const prompt = current
			? api.interactive && current.prompt()
			: host.prompt();

		if (!prompt) return;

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

function report(manager: SandboxSetup) {
	return [
		...(manager.probes.running ? ['Probing now…'] : []),
		...image_report(
			manager.settings()?.images ?? {},
			manager.probes.results,
		),
	];
}

export default function sandbox_registration(api: SandboxApi) {
	let preferences: Preferences | undefined;
	let setup: SandboxSetup | undefined;

	api.register_sandbox_manager((host): SandboxManager => {
		const manager = create_manager(api, host, () => preferences);
		setup = manager;

		api.register_command({
			...sandbox_command_info,
			run: (args, { ui, signal }) =>
				sandbox_command(args, manager, ui.panel.bind(ui), signal),
		});

		const workspace = {
			workspaces: manager.places(),
			time_of: (agent: string) => manager.time_of(agent),
		};

		if (api.settings_groups)
			return {
				...workspace,
				user_files: () => preferences?.user_files() ?? false,
			};

		return {
			...workspace,
			validate_images: parse_sandbox_images,
			probe: () => manager.probes.soon(),
			report: () => report(manager),
		};
	});

	// The host can identify the owner of saved fields only after registration.
	const manager = setup;

	if (manager && api.settings_groups)
		preferences = register_preferences(
			api,
			() => report(manager),
			() => manager.probes.soon(),
		);
}
