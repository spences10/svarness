/** What the sidebar and search need of a doc. */
export type DocLink = {
	readonly slug: string;
	readonly title: string;
	readonly description: string;
};

/** Docs under one heading of the sidebar. */
export type DocGroup = {
	readonly title: string;
	readonly docs: readonly DocLink[];
};

export type DocHeading = {
	readonly id: string;
	readonly text: string;
	readonly depth: number;
};
