export const default_agent_limit = 4;

export type AgentStatus =
	| 'queued'
	| 'running'
	| 'idle'
	| 'done'
	| 'failed'
	| 'stopped';

// Context files and skills as /context and /skills list them.
export type AgentInfo = {
	files: { path: string; bytes: number }[];
	skills: {
		name: string;
		description: string;
		path: string;
		scope: 'project' | 'user' | 'extension';
		// Hidden from the model: only the user can invoke it.
		hidden: boolean;
	}[];
	warnings: string[];
};
