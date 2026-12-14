import type { WorkspaceWriter } from '@svarness/domain';

// Tests can edit files between a snapshot and a write to simulate a stale change.
export function memory_writer(files: Record<string, string> = {}) {
	const writer: WorkspaceWriter = {
		async resolve(path) {
			return { path };
		},
		async snapshot(path) {
			return files[path] ?? null;
		},
		async write(path, before, after) {
			if ((files[path] ?? null) !== before) return 'stale';
			files[path] = after;

			return 'applied';
		},
		async remove(path, expected) {
			if (files[path] !== expected) return 'stale';
			delete files[path];

			return 'applied';
		},
	};

	return { files, writer };
}
