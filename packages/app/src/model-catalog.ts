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

export const thinking_levels = [
	{ value: 'off', label: 'Off' },
	{ value: 'minimal', label: 'Minimal' },
	{ value: 'low', label: 'Low' },
	{ value: 'medium', label: 'Medium' },
	{ value: 'high', label: 'High' },
	{ value: 'xhigh', label: 'Extra high' },
	{ value: 'max', label: 'Max' },
] as const;
