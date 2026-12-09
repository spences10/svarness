import { format_elapsed } from './thinking.ts';
import {
	ask_before_text,
	auto_apply_text,
	checking_text,
	compacting_text,
	esc_to_stop_text,
	ready_text,
	replying_text,
	review_required_text,
	reverting_text,
	round_limit_text,
	using_text,
} from './wording/index.ts';

// What the app is doing right now, as both screens show it on the
// composer's top border. The keys it names (Esc, Enter) work in both.
export type StatusInput = {
	phase:
		| 'idle'
		| 'replying'
		| 'checking'
		| 'reverting'
		| 'compacting';
	// The tool being used, if any.
	activity?: string | null;
	// Set while the turn waits at its tool round limit.
	round_limit?: number | null;
	// How long the running turn has gone; absent while idle.
	elapsed_ms?: number;
	// A change or command waits for review.
	reviewing: boolean;
	// Something the app itself is doing, e.g. "Running command".
	busy?: string;
};

export function status_words({
	phase,
	activity,
	round_limit,
	elapsed_ms,
	reviewing,
	busy,
}: StatusInput) {
	if (busy) return busy;

	if (reviewing) return review_required_text;

	if (round_limit) return round_limit_text(round_limit);

	const time =
		elapsed_ms === undefined
			? ''
			: format_elapsed(Math.max(0, elapsed_ms));

	if (activity) return using_text + activity + (time && ` · ${time}`);

	const stop = time
		? ` ${time} · ${esc_to_stop_text}`
		: ` ${esc_to_stop_text}`;

	if (phase === 'reverting') return reverting_text + stop;

	if (phase === 'replying') return replying_text + stop;

	if (phase === 'checking') return checking_text + stop;

	if (phase === 'compacting') return compacting_text + stop;

	return ready_text;
}

// The edit mode as both headers name it.
export const mode_label = (auto: boolean) =>
	auto ? auto_apply_text : ask_before_text;
