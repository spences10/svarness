import type { Settings } from '../settings/settings.svelte.ts';
import { message } from './commands.ts';

export function suggest_command(args: string, settings: Settings) {
	const wanted = args.trim().toLowerCase();

	if (wanted && wanted !== 'on' && wanted !== 'off')
		throw new Error('Use /suggest on or /suggest off.');

	if (wanted) settings.set('suggest', wanted);

	return message(
		settings.suggest === 'on'
			? 'Next-prompt suggestion on · one extra request per turn. /suggest off stops it.'
			: 'Next-prompt suggestion off.',
	);
}
