// What a saved setting choice means for a turn.
import {
	unlimited_rounds,
	type CompactionSettings,
} from '@svarness/core';

// When to compact by itself and how much recent text stays; Pi's default
// fills in what a choice leaves out.
export function compaction_settings(
	choice: string,
	keep = 'pi',
): CompactionSettings {
	if (choice === 'off') return { enabled: false };

	return {
		enabled: true,
		...(choice !== 'pi' && { reserve_tokens: Number(choice) }),
		...(keep !== 'pi' && { keep_recent_tokens: Number(keep) }),
	};
}

// The tool rounds a saved choice stands for; Off is unlimited.
export function round_count(choice: string): number {
	if (choice === 'off') return unlimited_rounds;

	return Number(choice) || 100;
}

// The Shell review choice as a review rule; Follow edit mode is none.
export const shell_rule = (choice: string) =>
	choice === 'always' || choice === 'destructive'
		? choice
		: undefined;
