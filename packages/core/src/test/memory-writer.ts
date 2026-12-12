import type { WorkspaceWriter } from '../contracts.ts';

export type WriterTrace = {
	writes: [string, string | null, string][];
	removals: string[];
};

// Tests can edit files between snapshot and write or undo. Trace only applied changes.
export function memory_writer(
	files: Record<string, string> = {},
	trace?: WriterTrace,
): WorkspaceWriter {
	return {
		async resolve(path) {
			return { path };
		},
		async snapshot(path) {
			return files[path] ?? null;
		},
		async write(path, before, after) {
			if ((files[path] ?? null) !== before) return 'stale';
			files[path] = after;
			trace?.writes.push([path, before, after]);

			return 'applied';
		},
		async remove(path, expected) {
			if (files[path] !== expected) return 'stale';
			delete files[path];
			trace?.removals.push(path);

			return 'applied';
		},
	};
}
