import {
	masked_in,
	type Conversation,
	type WorkspaceTools,
} from '@svarness/core';
import { create_secret_mask, policy_files } from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import { talk_keys } from '@svarness/talk';
import { capabilities_summary } from './commands';
import { policy_note } from './guardrails-text';
import { start_extensions } from './extensions';
import type { AppServices } from './services';
import type { Settings } from './settings.svelte';

// The keys stored for models and talk, read afresh at each use.
export const known_secrets = (
	live: typeof import('@svarness/model'),
	access: Pick<ModelAccess, 'auth_path'>,
) => [
	...live.stored_secrets(access.auth_path),
	...talk_keys(access.auth_path),
];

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

	// Tool output is masked while the setting is on, including the keys
	// stored for models and talk, read afresh at each tool result.
	const mask = create_secret_mask({
		enabled: () => settings.mask_secrets === 'on',
		known: () => known_secrets(live, access),
	});

	const model = live.create_live_model(
		{
			read: tools.read,
			list: tools.list,
			codemode: tools.codemode,
			mask,
		},
		() => ({
			provider: settings.provider,
			model: settings.model,
			thinking: settings.thinking,
		}),
		Promise.resolve(access),
		capabilities_summary() + ' ' + policy_note(policy_files(cwd)),
		agent.context,
		// Read at each ask, so turning it off stops the next request.
		() => settings.suggest === 'on',
	);

	// Extensions start with the session; their keys sit beside the model's.
	const extensions = start_extensions({
		auth_path: access.auth_path,
		cwd,
	});

	return { model, agent, extensions };
}

// Adds to the session's own services what only a live session has: its
// context files and skills, the size of what the last request sent, and
// how many secrets were masked in tool output this session.
// The browser twin reads the same object, so it sees them too.
export function bind_live_services(
	services: AppServices,
	opened: ReturnType<typeof open_live_model>,
	chat: Pick<Conversation, 'messages'>,
) {
	services.agent_info = opened.agent.info;
	services.context_breakdown = () =>
		opened.model.breakdown?.(chat.messages);
	const usage = services.usage.bind(services);

	services.usage = (scope) => {
		const summary = usage(scope);
		const masked = scope === 'session' ? masked_in(chat.messages) : 0;

		return masked ? { ...summary, masked } : summary;
	};
}
