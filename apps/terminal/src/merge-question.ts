import type { AskSpec, Questions } from '@svarness/ask-user';
import type { MergeQuestion } from '@svarness/team';

const merge_label = 'Merge';
const keep_label = 'Not now';

// The file lines of a diffstat shown in the question; the rest are counted.
const files_shown = 12;

// A diffstat's lines for the question: at most `files_shown` files, then how
// many more, then git's summary line.
function diffstat_lines(diffstat: string): string[] {
	const lines = diffstat
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);

	const files = lines.slice(0, -1);
	const more = files.length - files_shown;

	return [
		...files.slice(0, files_shown),
		...(more > 0
			? [`… ${more} more ${more === 1 ? 'file' : 'files'}`]
			: []),
		...lines.slice(-1),
	];
}

// Whether to merge the branch an agent left, when no pull request could be
// opened for it (docs/agents.md).
export function merge_question(branch: MergeQuestion): AskSpec {
	const commits = `${branch.commits} ${branch.commits === 1 ? 'commit' : 'commits'}`;

	return {
		question: [
			`Merge agent ${branch.agent}'s branch ${branch.branch} (${commits}) into this checkout?`,
			...diffstat_lines(branch.diffstat),
		].join('\n'),
		options: [
			{
				label: merge_label,
				description: "into the checkout's current branch",
			},
			{ label: keep_label, description: 'the branch is kept' },
		],
		multiple: false,
		free_text: false,
		dismissed: 'the branch is kept and nothing is merged',
	};
}

// The team's ask_merge over the session's shared questions: it waits its
// turn behind a question that is already up, and only Merge merges.
export const merge_asker =
	(questions: Questions) =>
	async (branch: MergeQuestion): Promise<boolean> => {
		const answer = await questions.ask_in_turn(
			merge_question(branch),
			new AbortController().signal,
		);

		return (
			answer.kind === 'answered' && answer.picked[0] === merge_label
		);
	};
