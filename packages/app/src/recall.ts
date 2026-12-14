import type { RecallPort } from '@svarness/domain';
import type { open_history } from '@svarness/history';

// The model's search of earlier sessions in this workspace. `current` is the
// session in use, which is left out; it is unknown until the session binds.
export function history_recall(
	history: Pick<ReturnType<typeof open_history>, 'search_messages'>,
	workspace: string,
	current: () => string | undefined,
): RecallPort {
	return {
		search: (query, limit) =>
			history.search_messages(
				workspace,
				current() ?? '',
				query,
				limit,
			),
	};
}
