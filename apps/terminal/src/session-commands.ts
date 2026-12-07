import type { Conversation, ImageAttachment } from '@svarness/core';
import type { TitleSource } from '@svarness/history';
import { revert_text } from './commands';
import { history_options } from './history-options';
import type { AppServices } from './services';

// Where a session's name came from, for /name with no argument.
const name_source: Record<TitleSource, string> = {
	derived: 'from the first message',
	auto: 'generated from the first exchange',
	manual: 'named by you',
};

// /undo: reverts the last turn's file changes.
export async function undo_command(chat: Conversation) {
	const summary = await chat.undo();

	return {
		kind: 'message' as const,
		text:
			summary.reverted ||
			summary.stale.length ||
			summary.failed.length
				? revert_text(summary)
				: 'Nothing to undo.',
	};
}

// /history: the sessions in this workspace to resume.
export function history_command(services?: AppServices) {
	const options = history_options(services);

	return options.length
		? { kind: 'history' as const, options }
		: {
				kind: 'message' as const,
				text: 'No saved sessions in this workspace.',
			};
}

// /new: another session in this workspace.
export function new_session_command(services?: AppServices) {
	if (!services) throw new Error('Session storage unavailable.');
	services.new_session();

	return {
		kind: 'message' as const,
		text: 'Started a new workspace session.',
	};
}

// /name: names this session, or says what its name is and where it came from.
export function name_command(args: string, services?: AppServices) {
	if (!services) throw new Error('Session storage unavailable.');

	const wanted = args.trim();

	if (wanted)
		return {
			kind: 'message' as const,
			text: `Session named · ${services.rename_session(wanted)}`,
		};

	const current = services.session_title();

	return {
		kind: 'message' as const,
		text: current
			? `Session name · ${current.title} (${name_source[current.source]})`
			: 'This session has no name yet. /name <text> names it.',
	};
}

// What the rewind panel offers at a turn.
export type RewindAction = 'files' | 'conversation' | 'branch';

// Rewind or branch at a turn: that turn's message and images, to edit and
// send again, and what happened to the files.
export async function rewind_to(
	chat: Conversation,
	services: AppServices | undefined,
	turn_index: number,
	action: RewindAction,
): Promise<{
	draft: string;
	images: ImageAttachment[];
	notice: string;
}> {
	const place = `turn ${turn_index + 1}`;

	if (action === 'branch') {
		if (!services) throw new Error('Session storage unavailable.');

		return {
			...services.branch_session(turn_index),
			notice: `Branched from ${place} · the original session is unchanged.`,
		};
	}

	const result = await chat.rewind(turn_index, {
		files: action === 'files',
	});

	return {
		...result,
		notice:
			action === 'files'
				? `Rewound to ${place} · ${revert_text(result.summary)}`
				: `Rewound to ${place} · files left as they are.`,
	};
}

// /web: opens this session in the browser twin.
export async function web_command(services?: AppServices) {
	if (!services) throw new Error('The browser twin is unavailable.');
	const url = await services.web();
	const opened = await services.open_url(url);

	return {
		kind: 'message' as const,
		text:
			(opened
				? `Opened the browser twin · ${url}`
				: `Browser twin · ${url}\nNo browser opener found: click or select the link to copy it.`) +
			'\nThe link carries a private token and stops working when you exit.',
	};
}
