// How a team message shows in the conversation: one row naming who sent it
// and what it is, before the text. The terminal and the page word it alike.

export const team_kind_titles = {
	result: 'Result',
	question: 'Question',
	status: 'Status',
} as const;

export const peer_unread_text = (count: number) =>
	`${count} unread peer ${count === 1 ? 'message' : 'messages'}`;

export const team_from_system_text = 'From the system';
export const team_from_coordinator_text = 'From the coordinator';

export const team_from_agent_text = (kind: string, name: string) =>
	`${kind} from agent ${name}`;

export const team_changes_text = (count: number) =>
	`${count} ${count === 1 ? 'change' : 'changes'}`;
