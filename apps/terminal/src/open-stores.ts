import { open_context } from '@svarness/context';
import { open_history } from '@svarness/history';
import type { Database } from 'bun:sqlite';
import { open_telemetry } from '@svarness/telemetry';
import type { SessionStores } from './session-services.svelte';

// The stores a session saves to, all in the one database. `auto_name` is
// read at each settled first exchange.
export function open_session_stores(
	db: Database,
	auto_name: () => boolean,
): SessionStores {
	return {
		history: open_history(db),
		telemetry: open_telemetry(db),
		context: open_context(db),
		auto_name,
	};
}
