import type { Conversation } from '@svarness/core';
import type { Settings } from './settings.svelte.ts';

// Commands that only read or write a setting, so the dispatch stays a table
// of names rather than a body of logic.

// /mode: switch between applying edits and reviewing them.
export function mode_command(
	chat: Pick<Conversation, 'mode' | 'toggle_mode'>,
) {
	chat.toggle_mode();

	return {
		kind: 'message' as const,
		text:
			chat.mode === 'auto'
				? 'Auto mode · edits apply immediately.'
				: 'Ask mode · each edit waits for your review.',
	};
}

// /check: the command run after a turn that changed files, per workspace.
export function check_command(
	args: string,
	chat: Pick<Conversation, 'can_check'>,
	settings: Settings,
) {
	if (!chat.can_check) throw new Error('Checks are unavailable.');
	settings.set('check', args.trim());

	return {
		kind: 'message' as const,
		text: settings.check_argv
			? 'Check after edits · ' + settings.check
			: 'Check cleared.',
	};
}

// /suggest: the next-prompt suggestion, which costs one request per turn.
export function suggest_command(args: string, settings: Settings) {
	const wanted = args.trim().toLowerCase();

	if (wanted && wanted !== 'on' && wanted !== 'off')
		throw new Error('Use /suggest on or /suggest off.');

	if (wanted) settings.set('suggest', wanted);

	return {
		kind: 'message' as const,
		text:
			settings.suggest === 'on'
				? 'Next-prompt suggestion on · one extra request per turn. /suggest off stops it.'
				: 'Next-prompt suggestion off.',
	};
}
