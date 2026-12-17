import type {
	SandboxPlace,
	SandboxManager,
	SandboxRemote,
} from '@svarness/domain/extension-sandbox';
import { box_context, type AgentContext } from '@svarness/model';
import type { SandboxPlaces } from './agent/ports.ts';
import { create_sandbox_runner } from './agent/sandbox/runner.ts';
import { create_sandbox_tools } from './agent/sandbox/tools.ts';
import type { Settings } from './settings/settings.svelte.ts';

export const context_at =
	(context: () => AgentContext, place: SandboxPlace) => () =>
		box_context(context(), place).context;

export function create_sandbox_ports(
	remote: SandboxRemote,
	place: SandboxPlace,
) {
	const { writer, view_script, ...tools } =
		create_sandbox_tools(remote);

	return {
		writer,
		tools,
		place,
		shell: create_sandbox_runner(remote),
		views: { run: view_script },
		sandbox: true,
	};
}

export function agent_sandboxes(
	current: () => SandboxManager['workspaces'] | undefined,
	settings: Pick<Settings, 'sandbox_user_files'>,
	context: () => AgentContext,
): SandboxPlaces {
	return {
		providers: () => current()?.providers() ?? [],
		text: () => current()?.text() ?? '',
		async open(provider, name) {
			const workspaces = current();

			if (!workspaces)
				throw new Error(`No sandbox provider ${provider} is ready.`);

			const workspace = await workspaces.open(
				provider,
				name,
				settings.sandbox_user_files === 'on'
					? (place) => box_context(context(), place).copies
					: undefined,
			);

			return {
				branch: workspace.branch,
				intro: workspace.intro,
				notes: workspace.notes,
				close: () => workspace.close(),
				ports: create_sandbox_ports(
					workspace.remote,
					workspace.place,
				),
			};
		},
	};
}
