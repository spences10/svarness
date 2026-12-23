import type { Mail } from 'svarness';
import type { Agent } from './agent.ts';

export function hand_back_text(
	agent: Agent,
	messages: readonly Mail[],
) {
	const { hand_back } = agent;

	if (hand_back.phase === 'lost')
		return `Agent ${agent.name}'s changes did not come back. ${hand_back.error}`;

	if (hand_back.phase === 'working') return undefined;
	const { result } = hand_back;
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
