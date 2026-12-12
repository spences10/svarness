import { format_elapsed } from './thinking.ts';
import {
	checking_text,
	compacting_text,
	esc_to_stop_text,
	ready_text,
	reverting_text,
	working_text,
} from './wording/index.ts';

// Both composers show turn progress. Tool details belong in the reply.
export type StatusInput = {
	phase:
		| 'idle'
		| 'replying'
		| 'checking'
		| 'reverting'
		| 'compacting';
	elapsed_ms?: number;
	busy?: string;
};

export function status_words({
	phase,
	elapsed_ms,
	busy,
}: StatusInput) {
	if (busy) return busy;

	if (phase === 'idle') return ready_text;

	const time =
		elapsed_ms === undefined
			? ''
			: ` ${format_elapsed(Math.max(0, elapsed_ms))}`;

	if (phase === 'replying') return working_text + time;

	const label = {
		checking: checking_text,
		compacting: compacting_text,
		reverting: reverting_text,
	}[phase];

	return `${label}${time}${time && ' ·'} ${esc_to_stop_text}`;
}
