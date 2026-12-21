import type { ChatMessage, Thinking } from '@svarness/domain';

export function end_thinking(
	{ thinking }: ChatMessage,
	at = Date.now(),
) {
	if (!thinking) return;
	const block = thinking.blocks?.at(-1);

	if (!block) {
		thinking.ms ??= Math.max(0, at - thinking.started_at);
	} else if (block.ms === undefined) {
		block.ms = Math.max(0, at - block.started_at);
		thinking.ms = (thinking.ms ?? 0) + block.ms;
	}
}

export function append_thinking(reply: ChatMessage, delta: string) {
	const { thinking } = reply;

	if (!thinking || !delta) return;
	thinking.blocks ??= [];
	const { blocks } = thinking;
	const last = blocks.at(-1);
	const at = reply.text.length;
	const reads = reply.reads?.length ?? 0;

	if (
		!last ||
		last.ms !== undefined ||
		last.at !== at ||
		last.reads !== reads
	) {
		if (last) end_thinking(reply);
		blocks.push({
			start: thinking.text.length,
			at,
			reads,
			started_at:
				thinking.ms === undefined ? thinking.started_at : Date.now(),
		});
	}

	thinking.text += delta;
}

// Older sessions only stored the combined text and timer, above the reply.
export function thinking_positions(thinking?: Thinking) {
	if (thinking?.blocks) return thinking.blocks;

	if (!thinking?.text.trim()) return [];

	return [{ ...thinking, start: 0, at: 0, reads: 0 }];
}

export function thinking_block(
	{ thinking }: ChatMessage,
	index = (thinking?.blocks?.length ?? 1) - 1,
): Thinking | undefined {
	if (!thinking) return;
	const blocks = thinking_positions(thinking);
	const block = blocks[index];

	if (!block) return;

	const text = thinking.text.slice(
		block.start,
		blocks[index + 1]?.start,
	);

	if (text.trim())
		return { text, started_at: block.started_at, ms: block.ms };
}
