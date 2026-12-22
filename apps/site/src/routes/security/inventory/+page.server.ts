import { inventories } from '#lib/server/inventories.ts';

export const load = () => ({
	reports: [...inventories.values()]
		.map(({ summary }) => summary)
		.sort(
			(a, b) =>
				Number(a.name.startsWith('@')) -
					Number(b.name.startsWith('@')) ||
				a.name.localeCompare(b.name) ||
				b.version.localeCompare(a.version, 'en', { numeric: true }),
		),
});
