import type { WorkspaceTools } from '@svarness/core';
import type { ModelAccess } from '@svarness/model';
import { capabilities_summary } from './commands';
import type { Settings } from './settings.svelte';

// The model for a live session, and the source of its context files and
// skills, which are read afresh at each reply and command.
export function open_live_model(
	live: typeof import('@svarness/model'),
	cwd: string,
	tools: WorkspaceTools,
	settings: Settings,
	access: ModelAccess,
) {
	const agent = live.create_agent_source(
		cwd,
		() => settings.project_context === 'on',
	);

	const model = live.create_live_model(
		tools,
		() => ({
			provider: settings.provider,
			model: settings.model,
			thinking: settings.thinking,
		}),
		Promise.resolve(access),
		capabilities_summary(),
		agent.context,
		// Read at each ask, so turning it off stops the next request.
		() => settings.suggest === 'on',
	);

	return { model, agent };
}
