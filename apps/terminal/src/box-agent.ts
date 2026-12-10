// The context a sandboxed agent is given: the session's, with the paths
// of the box (packages/model/src/box-context.ts).
import { box_context, type AgentContext } from '@svarness/model';
import type { SandboxPlace } from '@svarness/team';

/** The context of an agent working at `place`. */
export const context_at =
	(context: () => AgentContext, place: SandboxPlace) => () =>
		box_context(context(), place).context;
