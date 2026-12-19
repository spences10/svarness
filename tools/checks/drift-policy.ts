type PathExemptions = readonly {
	readonly path: string;
	readonly reason: string;
}[];

export const button_key_exempt: PathExemptions = [];

export const raw_tag_exempt: PathExemptions = [];

export const renderer_only_exempt: PathExemptions = [];

export const declaration_exempt: readonly {
	readonly name: string;
	readonly paths: readonly string[];
	readonly reason: string;
}[] = [];
