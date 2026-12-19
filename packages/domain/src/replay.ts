export const replay_actions = Object.freeze([
	'inspect',
	'capture',
	'verify',
	'preview',
	'run',
] as const);

export type ExtensionReplayRequest = {
	action: (typeof replay_actions)[number];
	case_name?: string | null;
	turn?: number | null;
	check?: string[] | null;
	model_query?: string | null;
	models?: string[] | null;
	strategy?: string | null;
	skill?: string | null;
	attempts?: number | null;
	optimize?: boolean | null;
	cheaper?: string | null;
	save_best?: string | null;
	checkpoint?: string | null;
	record_checkpoints?: string | null;
};
