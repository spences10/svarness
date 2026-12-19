import type {
	ExtensionContext,
	ExtensionProvisions,
	ExtensionSandboxProvider,
	HarnessApi,
	SandboxHost,
	SandboxManager,
} from 'svarness';
import { clean_sandboxes } from './clean.ts';
import { sandbox_command, sandbox_command_info } from './commands.ts';
import type { GitHelpers } from './git.ts';
import { image_report } from './probe/report.ts';
import { builtin_providers } from './providers/index.ts';
import { SandboxKeyStore } from './setup/keys.ts';
import {
	register_preferences,
	type PreferenceApi,
} from './setup/preferences.ts';
import { SandboxSetup } from './setup/session.ts';
import { parse_sandbox_settings } from './setup/settings.ts';

export type Ready = (context: {
	signal: AbortSignal;
	ui: Pick<ExtensionContext['ui'], 'panel' | 'notify'>;
}) => Promise<void>;

type SandboxApi = Pick<
	HarnessApi,
	| 'cwd'
	| 'config_dir'
	| 'interactive'
	| 'secrets'
	| 'register_command'
> &
	PreferenceApi & {
		helpers: GitHelpers &
			Pick<HarnessApi['helpers'], 'fetch_no_idle_timeout'>;
		on(event: 'ready', handler: Ready): void;
		provide(
			key: 'sandbox',
			create: ExtensionProvisions['sandbox'],
		): void;
		provided(
			key: 'sandbox.provider',
		): readonly ExtensionSandboxProvider[];
	};

type Preferences = ReturnType<typeof register_preferences>;

function create_manager(
	api: SandboxApi,
	host: SandboxHost,
	store: SandboxKeyStore,
	builtins: ReturnType<typeof builtin_providers>,
	preferences: () => Preferences,
) {
	const setup = new SandboxSetup({
		cwd: api.cwd,
		store,
		config_dir: api.config_dir,
		helpers: api.helpers,
		builtins,
		session: () => host.session(),
		sandbox: () => {
			return parse_sandbox_settings(preferences().settings());
		},
		changed: () => {
			host.changed();
			preferences().changed();
		},
	});

	setup.live = () => host.live();
	setup.registered_providers = () =>
		api.provided('sandbox.provider');

	api.on('ready', async ({ ui, signal }) => {
		// Providers other extensions registered since setup may take keys too.
		await setup.load_keys();

		const session = setup.session();

		if (signal.aborted) return;

		const current = preferences();
		if (current.settings().probe !== 'off') setup.probes.soon();

		if (!session) return;

		if (!api.interactive || !current.prompt()) return;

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

export default async function sandbox_registration(api: SandboxApi) {
	let preferences: Preferences | undefined;
	let setup: SandboxSetup | undefined;
	const store = new SandboxKeyStore(api.secrets);

	// Keys load before registration returns so readiness is known up front.
	const builtins = builtin_providers((url, init) =>
		api.helpers.fetch_no_idle_timeout(url, init),
	);

	await store.load(
		builtins.filter((entry) => entry.key).map((entry) => entry.id),
	);

	api.provide('sandbox', (host): SandboxManager => {
		const manager = create_manager(api, host, store, builtins, () => {
			if (!preferences)
				throw new Error('Sandbox preferences are not registered');

			return preferences;
		});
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

		return {
			...workspace,
			user_files: () => preferences?.user_files() ?? false,
		};
	});

	// The host can identify the owner of saved fields only after registration.
	const manager = setup;

	if (manager)
		preferences = register_preferences(
			api,
			() => report(manager),
			() => manager.probes.soon(),
		);
}
