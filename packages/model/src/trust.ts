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

/** Trusted or not (undefined: not decided), and what decided it. */
export type TrustDecision = { trusted?: boolean; from: string };

export type TrustInput = {
	// The workspace folder, already a real path.
	cwd: string;
	store: TrustStore;
	// --approve (true) or --no-approve (false), for this run.
	override?: boolean;
	// The Project trust setting: ask, always or never.
	setting: string;
	// Told why the saved decisions could not be read.
	on_error?: (message: string) => void;
};

/**
 * The decision that needs no question: the command line's, then the
 * saved one for the folder or its closest parent, then the Project
 * trust setting. Both `ProjectTrust` (the app, which puts an answer
 * given this session first and asks when this is undecided) and
 * `svarness eval` use it.
 */
export function decide_trust(input: TrustInput): TrustDecision {
	const { cwd, store, override, setting, on_error } = input;

	if (override !== undefined)
		return {
			trusted: override,
			from: override ? '--approve' : '--no-approve',
		};

	let saved: SavedTrust | undefined;

	try {
		saved = store.saved(cwd);
	} catch (error) {
		on_error?.(
			error instanceof Error ? error.message : String(error),
		);
	}

	if (saved)
		return {
			trusted: saved.trusted,
			from: `saved for ${saved.path}`,
		};

	if (setting === 'always')
		return { trusted: true, from: 'Project trust: Always (F2)' };

	if (setting === 'never')
		return { trusted: false, from: 'Project trust: Never (F2)' };

	return { from: 'not decided yet' };
}
