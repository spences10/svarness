import type { TitleSource } from '@svarness/history';
import { history_options } from './history-options';
import type { AppServices } from './services';

// Where a session's name came from, for /name with no argument.
const name_source: Record<TitleSource, string> = {
	derived: 'from the first message',
	auto: 'generated from the first exchange',
	manual: 'named by you',
};

// /history: the sessions in this workspace to resume.
export function history_command(services?: AppServices) {
	const options = history_options(services);

	return options.length
		? { kind: 'history' as const, options }
		: {
				kind: 'message' as const,
				text: 'No saved sessions in this workspace.',
			};
}

// /new: another session in this workspace.
export function new_session_command(services?: AppServices) {
	if (!services) throw new Error('Session storage unavailable.');
	services.new_session();

	return {
		kind: 'message' as const,
		text: 'Started a new workspace session.',
	};
}

// /name: names this session, or says what its name is and where it came from.
export function name_command(args: string, services?: AppServices) {
	if (!services) throw new Error('Session storage unavailable.');

	const wanted = args.trim();

	if (wanted)
		return {
			kind: 'message' as const,
			text: `Session named · ${services.rename_session(wanted)}`,
		};

	const current = services.session_title();

	return {
		kind: 'message' as const,
		text: current
			? `Session name · ${current.title} (${name_source[current.source]})`
			: 'This session has no name yet. /name <text> names it.',
	};
}
