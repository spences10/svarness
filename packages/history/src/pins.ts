import type { PinnedWidget } from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

// The widgets pinned to a session, kept as JSON so a resume starts them again.
export function open_pins(db: Database) {
	const write = db.prepare(
		'UPDATE sessions SET pins_json = ? WHERE workspace = ? AND id = ?',
	);

	return {
		// Needs the session to be saved first.
		save: (
			workspace: string,
			id: string,
			pins: readonly PinnedWidget[],
		) => {
			write.run(
				pins.length ? JSON.stringify(pins) : null,
				workspace,
				id,
			);
		},
	};
}
