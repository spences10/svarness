import type { ClientExtension } from '../extension.ts';
import { agent_nav } from './nav.svelte.ts';

export { agent_nav, type AgentActions } from './nav.svelte.ts';

// The agents panel's keys in the composer, as in the terminal. The panel
// itself is client/agents-panel.svelte, and the page's server half is the
// terminal's agents extension (apps/terminal/src/extensions/agents/index.ts).
export const agent_keys: ClientExtension = {
	id: 'agents',
	mount(host) {
		return {
			key: (event) => agent_nav.key(event, host.text()),
			hint: () => agent_nav.hint,
		};
	},
};
