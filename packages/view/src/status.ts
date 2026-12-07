import { format_elapsed } from './thinking';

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

	if (reviewing) return 'Review required';

	if (round_limit)
		return `Continue for another ${round_limit} rounds? Enter continues · Esc stops`;

	const time =
		elapsed_ms === undefined
			? ''
			: format_elapsed(Math.max(0, elapsed_ms));

	if (activity) return 'Using ' + activity + (time && ` · ${time}`);

	const stop = time ? ` ${time} · Esc to stop` : ' Esc to stop';

	if (phase === 'reverting') return 'Reverting files…' + stop;

	if (phase === 'replying') return 'Replying…' + stop;

	if (phase === 'checking') return 'Running check…' + stop;

	if (phase === 'compacting')
		return 'Compacting the conversation…' + stop;

	return 'Ready';
}

// The edit mode as both headers name it.
export const mode_label = (auto: boolean) =>
	auto ? 'Auto-apply edits' : 'Ask before edits';
