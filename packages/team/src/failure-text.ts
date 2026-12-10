import type { Agent } from './agent.svelte.ts';

const awaiting = new Set(['loading', 'ready', 'busy']);

/**
 * What can still be done about the work of an agent that has its own
 * checkout, from where its checkout stands: the branch its changes came
 * back on, that there are none, or that they did not come back and the
 * sandbox is kept. Empty for an agent working in the parent's checkout,
 * and once the user has decided about its branch (the coordinator was
 * told then). The `!result` case is only reached while the checkout is
 * still closing.
 */
export function recovery_text(agent: Agent) {
	if (agent.branch === undefined) return '';
	const { result, workspace_error: failure, branch_state } = agent;

	if (failure !== undefined)
		return /did not come back/.test(failure)
			? failure
			: `Its changes did not come back. ${failure}`;

	if (!result) return 'Its changes are still being brought back.';

	if (branch_state && !awaiting.has(branch_state.phase)) return '';
	const { branch, commits, diffstat, note } = result;
	const lines: string[] = [];

	if (!result.kept)
		lines.push('It made no changes, so there is nothing to recover.');
	else
		lines.push(
			`Its changes are on branch ${branch} (${commits} commit${commits === 1 ? '' : 's'}):\n${diffstat}`,
			agent.prompt_branch && branch_state
				? 'The user can Merge, Keep or Discard the branch in the review panel.'
				: `The branch is kept; nothing is merged. \`git diff HEAD...${branch}\` shows it.`,
		);

	if (note) lines.push(note);

	return lines.join('\n');
}

/** The result an agent that failed posts: why, and what can be done now. */
export function agent_failure_text(agent: Agent) {
	return [`Failed: ${agent.error}`, recovery_text(agent)]
		.filter(Boolean)
		.join('\n');
}

/** Why a message to a finished agent is refused, and for a failed one what became of its work. */
export function finished_text(agent: Agent) {
	return [
		`Agent ${agent.name} is ${agent.status}.`,
		agent.status === 'failed' && recovery_text(agent),
	]
		.filter(Boolean)
		.join(' ');
}
