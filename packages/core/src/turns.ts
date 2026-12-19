import type { ChatMessage, Turn } from '@svarness/domain';

export function user_turn_index(
	messages: readonly ChatMessage[],
	end = messages.length,
) {
	let turn = -1;

	for (let i = 0; i < end; i++)
		if (messages[i].role === 'user') turn++;

	return turn;
}

export function build_turns(
	messages: readonly ChatMessage[],
): Turn[] {
	const turns: Turn[] = [];

	messages.forEach((message, at_message) => {
		if (message.role === 'user')
			return turns.push({
				index: turns.length,
				user_text: message.text,
				user_images: message.images ?? [],
				at_message,
				changes_applied: 0,
				files: [],
			});
		const turn = turns.at(-1);

		for (const change of message.changes ?? []) {
			if (!turn || change.status !== 'applied') continue;
			turn.changes_applied++;

			if (!turn.files.includes(change.path))
				turn.files.push(change.path);
		}
	});

	return turns;
}
