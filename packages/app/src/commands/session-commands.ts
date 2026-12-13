import type { Conversation, ImageAttachment } from '@svarness/core';
import type { TitleSource } from '@svarness/history';
import { compaction_label, type RewindChoice } from '@svarness/view';
import { history_options } from '../history-options.ts';
import { revert_text } from '../revert-text.ts';
import type { AppServices } from '../services.ts';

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

// /compact: the turns before the recent ones become a summary the model
// writes; text after the command is what the summary should focus on.
export async function compact_command(
	args: string,
	chat: Conversation,
) {
	const compaction = await chat.compact(args.trim() || undefined);

	return {
		kind: 'message' as const,
		text: compaction
			? `${compaction_label(compaction)} · click the card to read the summary`
			: 'Nothing to compact: the recent turns are always kept, and nothing older is left.',
	};
}

// What a rewind or branch at a turn says when it drops a compaction.
const compaction_note = (chat: Conversation, turn_index: number) =>
	chat.messages
		.slice(chat.turns[turn_index]?.at_message ?? Infinity)
		.some((m) => m.compaction)
		? ' · compaction undone, so the turns it summarised are sent in full again'
		: '';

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

// Keep the full address on a line of its own for selection on either screen.
export function session_command(services: AppServices) {
	const name = services.session_name?.() || 'Untitled';

	return {
		kind: 'message' as const,
		text: [
			[{ text: 'Session ID', role: 'heading' as const }],
			[{ text: services.current_session() }],
			[{ text: `Name · ${name}` }],
			[{ text: `Workspace · ${services.workspace}` }],
		],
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

// /rewind: the panel of turns to go back to, or why there is nothing there.
export function rewind_command(
	chat: Pick<Conversation, 'turns'>,
): { kind: 'rewind' } | { kind: 'message'; text: string } {
	if (chat.turns.length) return { kind: 'rewind' };

	return { kind: 'message', text: 'Nothing to rewind to yet.' };
}

// Rewind or branch at a turn: that turn's message and images, to edit and
// send again, and what happened to the files.
export async function rewind_to(
	chat: Conversation,
	services: AppServices | undefined,
	turn_index: number,
	action: RewindChoice,
): Promise<{
	draft: string;
	images: ImageAttachment[];
	notice: string;
}> {
	const place = `turn ${turn_index + 1}`;
	const dropped = compaction_note(chat, turn_index);

	if (action === 'branch') {
		if (!services) throw new Error('Session storage unavailable.');

		return {
			...services.branch_session(turn_index),
			notice: `Branched from ${place} · the original session is unchanged${dropped}.`,
		};
	}

	const result = await chat.rewind(turn_index, {
		files: action === 'files',
	});

	return {
		...result,
		notice:
			action === 'files'
				? `Rewound to ${place} · ${revert_text(result.summary)}${dropped}`
				: `Rewound to ${place} · files left as they are${dropped}.`,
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
