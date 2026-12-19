export type DocLink = {
	readonly slug: string;
	readonly title: string;
	readonly description: string;
};

export type DocGroup<T = DocLink> = {
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly action: { readonly label: string; readonly href: string };
	readonly topics: readonly {
		readonly title: string;
		readonly docs: readonly T[];
	}[];
};

export type DocHeading = {
	readonly id: string;
	readonly text: string;
	readonly depth: number;
};
