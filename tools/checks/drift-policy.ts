export const button_key_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const raw_tag_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const renderer_only_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const declaration_exempt: readonly {
	readonly name: string;
	readonly paths: readonly string[];
	readonly reason: string;
}[] = [];
