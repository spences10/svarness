// What a saved setting choice means for a turn.
import {
	unlimited_rounds,
	type CompactionSettings,
} from '@svarness/core';

// When to compact by itself; Pi's default fills in what a choice leaves out.
export function compaction_settings(
	choice: string,
): CompactionSettings {
	if (choice === 'off') return { enabled: false };

	return choice === 'pi'
		? { enabled: true }
		: { enabled: true, reserve_tokens: Number(choice) };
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
