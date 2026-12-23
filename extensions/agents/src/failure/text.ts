import type { Agent } from '../agent.ts';

function recovery_text(agent: Agent) {
	if (agent.branch === undefined) return '';
	const { hand_back } = agent;

	if (hand_back.phase === 'lost')
		return /did not come back/.test(hand_back.error)
			? hand_back.error
			: `Its changes did not come back. ${hand_back.error}`;

	if (hand_back.phase === 'working')
		return 'Its changes are still being brought back.';

	// The branch outcome was already reported.
	if ('detail' in hand_back) return '';
	const { result, phase } = hand_back;
	const { branch, commits, diffstat, note } = result;
	const lines: string[] = [];

	if (!result.kept)
		lines.push('It made no changes, so there is nothing to recover.');
	else
		lines.push(
			`Its changes are on branch ${branch} (${commits} commit${commits === 1 ? '' : 's'}):\n${diffstat}`,
			agent.prompt_branch && phase !== 'returned'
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
