export const default_agent_limit = 4;

export const agent_post_kinds = [
	'status',
	'message',
	'question',
] as const;

export const team_mail_kinds = [
	...agent_post_kinds,
	'result',
] as const;

export type MailKind = (typeof team_mail_kinds)[number];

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
