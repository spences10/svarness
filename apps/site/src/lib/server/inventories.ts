import { inventory_summary } from './inventory-report.ts';

const sources = import.meta.glob<string>(
	'$repo/security/sbom/*.cdx.json',
	{
		query: '?raw',
		import: 'default',
		eager: true,
	},
);

export const inventories = new Map(
	Object.entries(sources).map(([path, text]) => {
		const summary = inventory_summary(text);

		if (!path.endsWith('/' + summary.file))
			throw new Error(
				`Inventory filename does not match its package: ${path}`,
			);

		return [summary.file, { summary, text }];
	}),
);
