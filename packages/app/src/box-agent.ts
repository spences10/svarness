import { box_context, type AgentContext } from '@svarness/model';
import type { SandboxPlace } from '@svarness/team';

export const context_at =
	(context: () => AgentContext, place: SandboxPlace) => () =>
		box_context(context(), place).context;
