export const default_agent_limit = 4;

export type AgentStatus =
	| 'queued'
	| 'running'
	| 'idle'
	| 'done'
	| 'failed'
	| 'stopped';

export type AgentInfo = {
	files: { path: string; bytes: number }[];
	skills: {
		name: string;
		description: string;
		path: string;
		scope: 'project' | 'user' | 'extension';
		hidden: boolean;
	}[];
	warnings: string[];
};
