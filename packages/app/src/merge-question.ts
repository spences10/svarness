import type { Questions } from './questions.ts';
import { extension_ui } from './extensions/forms.ts';
import type { MergeQuestion } from '@svarness/domain/harness-api';

// Only older providers ask the host to present a branch for review.
const files_shown = 12;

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

export function merge_asker(questions: Questions) {
	const ui = extension_ui(
		questions,
		new AbortController().signal,
		() => {},
	);

	return ({ branch, agent, commits, diffstat }: MergeQuestion) =>
		ui.confirm(
			`Merge ${branch} into the current checkout?`,
			[
				`Agent: ${agent} · Commits: ${commits}`,
				...diffstat_lines(diffstat),
			].join('\n'),
		);
}
