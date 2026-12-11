import type { ClientExtension } from '../extension.ts';

export { PageAgents } from './nav.svelte.ts';

// Esc in the agent composer returns to the picker before turn shortcuts.
export const agent_keys: ClientExtension = {
	id: 'agents',
	mount: (host) => ({
		key: (event) =>
			event.type === 'keydown' && (host.agent_key?.(event) ?? false),
	}),
};
