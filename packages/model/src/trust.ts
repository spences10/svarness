// Saved project trust decisions, in trust.json beside auth.json. Pi's store
// keeps them by canonical folder path, and the closest saved parent
// decides for a folder below it.
import { dirname } from 'node:path';
import { ProjectTrustStore } from '@earendil-works/pi-coding-agent';

// A saved decision and the folder it was saved for.
export type SavedTrust = { path: string; trusted: boolean };

export type TrustStore = {
	// The decision that applies to `cwd`, if any.
	saved(cwd: string): SavedTrust | undefined;
	// Saves a decision for `path`; null removes it.
	save(path: string, trusted: boolean | null): void;
};

// The store in the folder of `auth_path` ($XDG_CONFIG_HOME/svarness).
export function open_trust_store(auth_path: string): TrustStore {
	const store = new ProjectTrustStore(dirname(auth_path));

	return {
		saved(cwd) {
			const entry = store.getEntry(cwd);

			return entry
				? { path: entry.path, trusted: entry.decision }
				: undefined;
		},
		save: (path, trusted) => store.set(path, trusted),
	};
}
