export type DocLink = {
	readonly slug: string;
	readonly title: string;
	readonly description: string;
};

export type DocGroup = {
	readonly title: string;
	readonly docs: readonly DocLink[];
};

export type DocHeading = {
	readonly id: string;
	readonly text: string;
	readonly depth: number;
};
