import type { CommandRun } from '@svarness/core';
import {
	command_label,
	command_line,
	command_one_line,
} from './command.ts';
import { format_elapsed } from './thinking.ts';
import {
	checking_text,
	compacting_text,
	esc_to_stop_text,
	ready_text,
	replying_text,
	reverting_text,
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
	commands?: readonly CommandRun[];
	// How long the running turn has gone; absent while idle.
	elapsed_ms?: number;
	// Something the app itself is doing, e.g. "Running command".
	busy?: string;
};

export function status_words({
	phase,
	activity,
	commands,
	elapsed_ms,
	busy,
}: StatusInput) {
	if (busy) return busy;

	const time =
		elapsed_ms === undefined
			? ''
			: format_elapsed(Math.max(0, elapsed_ms));

	const run =
		phase === 'replying' &&
		commands?.findLast((item) => item.status === 'running');

	if (run)
		return `${command_label(run)} ${command_one_line(command_line(run))}`;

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
