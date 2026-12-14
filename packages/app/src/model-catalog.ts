import { thinking_values } from '@svarness/domain';

// What settings need from pi's catalogue. Never credentials.
export type ModelCatalog = {
	provider_name(id: string): string;
	model(
		provider: string,
		id: string,
	):
		| { thinking: readonly string[]; context_window?: number }
		| undefined;
};

export const thinking_levels = thinking_values.map((value) => ({
	value,
	label:
		value === 'xhigh'
			? 'Extra high'
			: value.charAt(0).toUpperCase() + value.slice(1),
}));
