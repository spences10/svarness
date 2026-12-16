import { watch_git_status, type GitSummary } from '@svarness/local';
import { createSubscriber } from 'svelte/reactivity';
import { composer_title_room } from '../composer.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { border_label, clip_label } from '../status.ts';
import { string_width } from '../string-width.ts';

// Only subscribe while the workspace label is visible. Changing a colour
// does not need a new watcher, but turning a Git command on or off does.
export function composer_git(
	workspace: string | undefined,
	status: boolean,
	diff: boolean,
) {
	let current: GitSummary | undefined;

	const follow = createSubscriber((update) => {
		if (!workspace || (!status && !diff)) return;
		const controller = new AbortController();
		void watch_git_status(
			workspace,
			{ status, diff },
			(summary) => {
				current = summary;
				update();
			},
			controller.signal,
		);

		return () => controller.abort();
	});

	return () => {
		follow();

		return current;
	};
}

function tone(style: string): 'accent' | 'muted' | 'text' {
	if (style === 'muted') return 'muted';

	return style === 'plain' ? 'text' : 'accent';
}

function indicators(counts: GitSummary['counts'], available: number) {
	if (!counts) return '';

	const parts = [
		counts.conflicts && `!${counts.conflicts}`,
		counts.unstaged && `±${counts.unstaged}`,
		counts.staged && `●${counts.staged}`,
		counts.untracked && `?${counts.untracked}`,
		counts.ahead && `↑${counts.ahead}`,
		counts.behind && `↓${counts.behind}`,
	];

	let suffix = '';

	for (const part of parts) {
		if (!part) continue;
		const next = `${suffix}\u00a0${part}`;

		if (string_width(next) > available) break;
		suffix = next;
	}

	return suffix;
}

export type GitPart = {
	text: string;
	tone: 'accent' | 'muted' | 'text' | 'success' | 'danger';
};

// Leave a readable branch prefix, then fit the line totals as a pair and
// as many whole file and commit counts as the remaining columns allow.
export function git_border(
	{ branch, counts, diff }: GitSummary,
	{ git_status, git_diff }: Pick<Settings, 'git_status' | 'git_diff'>,
	width: number,
) {
	let room = composer_title_room(width);

	const name =
		branch && git_status !== 'off' ? `⎇\u00a0${branch}` : '';

	const reserved = Math.min(string_width(name), 12);
	const parts: GitPart[] = [];

	if (diff && git_diff !== 'off') {
		const added = `+${diff.added}`;
		const removed = `-${diff.removed}`;
		const needed = added.length + removed.length + (name ? 2 : 1);

		if (needed <= room - reserved) {
			const colour = git_diff === 'colour';
			parts.push(
				{
					text: name ? added : `\u00a0${added}`,
					tone: colour ? 'success' : tone(git_diff),
				},
				{
					text: `\u00a0${removed}\u00a0`,
					tone: colour ? 'danger' : tone(git_diff),
				},
			);
			room -= needed;
		}
	}

	if (name) {
		const suffix = indicators(counts, room - reserved);
		const clipped = clip_label(name, room - string_width(suffix));
		const text = border_label(clipped + suffix, room);

		if (text) parts.unshift({ text, tone: tone(git_status) });
	}

	return parts;
}
