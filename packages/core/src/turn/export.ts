import type { ExtensionTurnExport } from '@svarness/domain/harness-api';
import type { Conversation } from '../conversation.svelte.ts';

type TurnData = {
	prompt: string;
	changes: {
		path: string;
		before: string | null;
		omitted?: boolean;
	}[];
	commands: number;
	compacted: boolean;
	images: number;
};

// Keep raw history out of extension objects and release it with the handle.
const exports = new WeakMap<ExtensionTurnExport, () => TurnData>();

export function export_turn(
	chat: Conversation,
	turn: number,
	check: () => void,
): ExtensionTurnExport {
	const selected = chat.turns[turn - 1];

	if (!selected) throw new Error('Unknown turn.');
	const later = chat.messages.slice(selected.at_message);

	const data = {
		prompt: selected.user_text,
		images: selected.user_images.length,
		compacted: chat.messages.some((m) => !!m.compaction),
		commands: later.reduce(
			(n, m) => n + (m.commands?.filter((c) => !c.tool).length ?? 0),
			0,
		),
		changes: later.flatMap((message) =>
			(message.changes ?? [])
				.filter(
					(c) => c.status === 'applied' || c.status === 'reverted',
				)
				.map(({ path, before, omitted }) => ({
					path,
					before,
					omitted,
				})),
		),
	};

	const handle = Object.freeze({ turn });
	exports.set(handle, () => {
		check();

		return data;
	});

	return handle;
}

export function turn_data(handle: ExtensionTurnExport) {
	const read = exports.get(handle);

	if (!read) throw new Error('Invalid turn export.');

	return read();
}
