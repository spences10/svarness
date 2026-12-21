import { discover_extensions } from './registry.ts';

// Share one npm search between the prerendered page and its JSON endpoint.
let snapshot: ReturnType<typeof discover_extensions> | undefined;

export function catalogue_snapshot() {
	snapshot ??= discover_extensions().catch((error) => {
		console.warn(
			'Could not build the npm extension catalogue:',
			error,
		);
		snapshot = undefined;

		return [];
	});

	return snapshot;
}
