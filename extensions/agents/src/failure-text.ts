import type { ExtensionAgent as Agent } from 'svarness';

const awaiting = new Set(['publishing', 'asking', 'merging']);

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
				? 'A pull request is opened for it, or the user is asked whether to merge it.'
				: `The branch is kept; nothing is merged. \`git diff HEAD...${branch}\` shows it.`,
		);

	if (note) lines.push(note);

	return lines.join('\n');
}

export function agent_failure_text(agent: Agent) {
	return [`Failed: ${agent.error}`, recovery_text(agent)]
		.filter(Boolean)
		.join('\n');
}

export function finished_text(agent: Agent) {
	return [
		`Agent ${agent.name} is ${agent.finished ? agent.status : 'stopping'}.`,
		agent.status === 'failed' && recovery_text(agent),
	]
		.filter(Boolean)
		.join(' ');
}
