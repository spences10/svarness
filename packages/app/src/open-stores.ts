import { open_context } from '@svarness/context';
import { legacy_data, open_history } from '@svarness/history';
import {
	open_observability,
	type ObservabilityOptions,
	type Redact,
} from '@svarness/observability';
import type { Database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import type { SessionStores } from './session/services.svelte.ts';

export function open_session_stores(
	db: Database,
	auto_name: () => boolean,
	redact: Redact,
	retention?: Pick<ObservabilityOptions, 'days' | 'events'>,
): SessionStores {
	return {
		transaction: (run, mode) => db.transaction(run, mode)(),
		history: open_history(db),
		legacy: (key, destination) => legacy_data(db, key, destination),
		telemetry: open_telemetry(db),
		context: open_context(db),
		observability: open_observability(db, { redact, ...retention }),
		auto_name,
	};
}
