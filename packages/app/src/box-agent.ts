import type {
	SandboxPlace,
	SandboxUserFiles,
} from '@svarness/domain/extension-sandbox';
import { box_context, type AgentContext } from '@svarness/model';
import type { OpenedWorkspace, SandboxPlaces } from '@svarness/team';
import type { Settings } from './settings/settings.svelte.ts';

export const context_at =
	(context: () => AgentContext, place: SandboxPlace) => () =>
		box_context(context(), place).context;

export type SandboxWorkspaces = Pick<
	SandboxPlaces,
	'providers' | 'text'
> & {
	open(
		provider: string,
		name: string,
		files?: SandboxUserFiles,
	): Promise<OpenedWorkspace>;
};

export function agent_sandboxes(
	workspaces: SandboxWorkspaces,
	settings: Pick<Settings, 'sandbox_user_files'>,
	context: () => AgentContext,
): SandboxPlaces {
	return {
		providers: () => workspaces.providers(),
		text: () => workspaces.text(),
		open: (provider, name) =>
			workspaces.open(
				provider,
				name,
				settings.sandbox_user_files === 'on'
					? (place) => box_context(context(), place).copies
					: undefined,
			),
	};
}
