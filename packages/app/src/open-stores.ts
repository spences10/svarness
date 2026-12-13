import { open_context } from '@svarness/context';
import { open_history } from '@svarness/history';
import {
	open_observability,
	type ObservabilityOptions,
	type Redact,
} from '@svarness/observability';
import type { Database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import type { SessionStores } from './session-services.svelte.ts';

// The stores a session saves to, all in the one database. `auto_name` is
// read at each settled first exchange. `redact` masks what the
// observability log stores; `retention` sets how long it keeps events.
export function open_session_stores(
	db: Database,
	auto_name: () => boolean,
	redact: Redact,
	retention?: Pick<ObservabilityOptions, 'days' | 'events'>,
): SessionStores {
	return {
		transaction: (write) => db.transaction(write)(),
		history: open_history(db),
		telemetry: open_telemetry(db),
		context: open_context(db),
		observability: open_observability(db, { redact, ...retention }),
		auto_name,
	};
}
