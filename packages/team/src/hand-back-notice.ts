import type { Agent } from './agent.svelte.ts';
import type { Mail } from './mailbox.svelte.ts';

/**
 * What the coordinator is told when an agent's checkout has closed: the
 * branch and its diffstat, or that the changes did not come back and the
 * sandbox was kept. Not a branch the agent's own result post names, nor
 * one the user reviews (`prompt_branch`: they are told the outcome instead).
 * Undefined when there is nothing to add.
 */
export function hand_back_text(
	agent: Agent,
	messages: readonly Mail[],
) {
	// A failed agent's own result says what became of its work.
	if (agent.status === 'failed') return undefined;
	const { result, workspace_error: failure } = agent;

	if (failure !== undefined)
		return `Agent ${agent.name}'s changes did not come back. ${failure}`;

	if (!result) return undefined;
	const { branch, commits, diffstat, note } = result;
	const lines: string[] = [];

	if (!result.kept)
		lines.push(
			`Agent ${agent.name} left no changes; branch ${branch} was deleted.`,
		);
	else if (!agent.prompt_branch) {
		const own = messages.findLast(
			(mail) => mail.from === agent.name && mail.kind === 'result',
		);

		if (!own?.text.includes(branch))
			lines.push(
				`Agent ${agent.name}'s changes are on branch ${branch} (${commits} commit${commits === 1 ? '' : 's'}):\n${diffstat}`,
			);
	}

	if (note) lines.push(note);

	return lines.length ? lines.join('\n') : undefined;
}
