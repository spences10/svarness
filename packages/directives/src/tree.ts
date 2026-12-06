export type TreeEntry = { name: string; children: TreeEntry[] };

export type TreeLine = {
	// Connector prefix such as "│  ├─ ".
	prefix: string;
	name: string;
	folder: boolean;
};

// Flattens a tree to lines with ├─ └─ │ connectors.
export function tree_lines(
	entries: readonly TreeEntry[],
	trail = '',
): TreeLine[] {
	return entries.flatMap((entry, i) => {
		const last = i === entries.length - 1;

		return [
			{
				prefix: trail + (last ? '└─ ' : '├─ '),
				name: entry.name,
				folder: entry.name.endsWith('/') || entry.children.length > 0,
			},
			...tree_lines(entry.children, trail + (last ? '   ' : '│  ')),
		];
	});
}
