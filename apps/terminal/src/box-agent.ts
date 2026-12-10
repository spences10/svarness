// What a sandboxed agent is told, built for the sandbox: its context with
// the paths of the box (packages/model/src/box-context.ts) and a note on
// the guardrails that says what is true for it.
import { policy_files } from '@svarness/local';
import { box_context, type AgentContext } from '@svarness/model';
import type { SandboxPlace } from '@svarness/team';
import { capabilities_summary } from './commands.ts';
import { policy_note } from './guardrails-text.ts';

/** The guardrails the agent works under, in the sandbox. */
export const sandbox_policy_note =
	"The user's guardrails policy is read on their machine. Here, its secrets denylist covers your read, list and write tools but not each shell command, and its coding rules cover your file changes and commands. You cannot change it: a copy of .svarness/guardrails.json that came with the repository is an ordinary file in the sandbox, editing it changes nothing about the policy, and the edit would come back on your branch. If a rule blocks a call, say what was blocked and ask the user.";

/** The context of an agent working at `place`. */
export const context_at =
	(context: () => AgentContext, place: SandboxPlace) => () =>
		box_context(context(), place).context;

/**
 * The capabilities text and the context an agent is given: for the
 * session's own folder `cwd`, or, at `place`, for the sandbox, with its
 * guardrails note and its paths.
 */
export const prompt_for = (
	place: SandboxPlace | undefined,
	context: () => AgentContext,
	cwd: string,
): [string, () => AgentContext] =>
	place
		? [
				`${capabilities_summary()} ${sandbox_policy_note}`,
				context_at(context, place),
			]
		: [
				`${capabilities_summary()} ${policy_note(policy_files(cwd))}`,
				context,
			];
