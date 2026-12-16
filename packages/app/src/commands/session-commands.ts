import type { Conversation } from '@svarness/core';
import type { ImageAttachment } from '@svarness/domain';
import type { TitleSource } from '@svarness/history';
import {
	compaction_label,
	type RewindChoice,
} from '@svarness/presentation';
import { history_options } from '../history-options.ts';
import { revert_text } from '../revert-text.ts';
import type { AppServices } from '../services.ts';

const name_source: Record<TitleSource, string> = {
	derived: 'from the first message',
	auto: 'generated from the first exchange',
	manual: 'named by you',
};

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

const compaction_note = (chat: Conversation, turn_index: number) =>
	chat.messages
		.slice(chat.turns[turn_index]?.at_message ?? Infinity)
		.some((m) => m.compaction)
		? ' · compaction undone, so the turns it summarised are sent in full again'
		: '';

export function history_command(services?: AppServices) {
	const options = history_options(services);

	return options.length
		? { kind: 'history' as const, options }
		: {
				kind: 'message' as const,
				text: 'No saved sessions in this workspace.',
			};
}

function session_storage(services?: AppServices) {
	if (!services) throw new Error('Session storage unavailable.');

	return services;
}

export function new_session_command(services?: AppServices) {
	session_storage(services).new_session();

	return {
		kind: 'message' as const,
		text: 'Started a new workspace session.',
	};
}

export function fork_command(
	args: string,
	chat: Pick<Conversation, 'messages'>,
	services?: AppServices,
) {
	if (!chat.messages.length)
		return { kind: 'message' as const, text: 'Nothing to fork yet.' };

	session_storage(services).branch_session(null, args.trim());

	return {
		kind: 'message' as const,
		text: 'Switched to a fork. Files are shared. Return to the original with /history.',
	};
}

export function session_command(source?: AppServices) {
	const services = session_storage(source);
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

export function name_command(args: string, source?: AppServices) {
	const services = session_storage(source);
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

export function rewind_command(
	chat: Pick<Conversation, 'turns'>,
): { kind: 'rewind' } | { kind: 'message'; text: string } {
	if (chat.turns.length) return { kind: 'rewind' };

	return { kind: 'message', text: 'Nothing to rewind to yet.' };
}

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
		return {
			...session_storage(services).branch_session(turn_index),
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
