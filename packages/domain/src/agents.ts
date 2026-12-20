import type { CommandRun } from './command-contracts.js';

export const coordinator = 'coordinator';

export const everyone = 'all';

export const agent_tools = [
	'write',
	'shell',
	'views',
	'recall',
	'extensions',
] as const;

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

export type MailOutcome =
	| 'quiet'
	| 'queued'
	| 'steer'
	| 'inbox'
	| 'failed'
	| 'unconfirmed';

export type Mail = {
	id: string;
	from: string;
	to: string;
	kind: MailKind;
	text: string;
	commands?: CommandRun[];
	time: number;
	reply_to?: string;
	deliveries: { recipient: string; outcome: MailOutcome }[];
};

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
		scope: 'project' | 'svarness' | 'user' | 'extension';
		hidden: boolean;
	}[];
	warnings: string[];
};
