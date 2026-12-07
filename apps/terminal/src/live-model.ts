import type { Conversation, WorkspaceTools } from '@svarness/core';
import type { ModelAccess } from '@svarness/model';
import { capabilities_summary } from './commands';
import { start_extensions } from './extensions';
import type { AppServices } from './services';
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

	// Extensions start with the session; their keys sit beside the model's.
	const extensions = start_extensions({
		auth_path: access.auth_path,
	});

	return { model, agent, extensions };
}

// Adds to the session's own services what only a live session has: its
// context files and skills, and the size of what the last request sent.
// The browser twin reads the same object, so it sees them too.
export function bind_live_services(
	services: AppServices,
	opened: ReturnType<typeof open_live_model>,
	chat: Pick<Conversation, 'messages'>,
) {
	services.agent_info = opened.agent.info;
	services.context_breakdown = () =>
		opened.model.breakdown?.(chat.messages);
}
