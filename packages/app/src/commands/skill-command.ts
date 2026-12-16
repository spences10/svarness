import type { Conversation } from '@svarness/core';
import type { AgentInfo, ExtensionResult } from '@svarness/domain';
import { skill_prompt } from '@svarness/model';

export const skill_prefix = 'skill:';

export function skill_command(
	chat: Conversation,
	info: AgentInfo | undefined,
	command: string,
	args: string,
): ExtensionResult {
	if (!info) throw new Error('Skills are unavailable in this mode.');
	const name = command.slice(skill_prefix.length);

	if (!name) throw new Error('Usage: /skill:name [request]');
	const skill = skill_prompt(info, name, args);
	const text = `/${command}` + (args ? ` ${args}` : '');

	// Clear the command and release the composer before starting the turn.
	return {
		kind: 'done',
		after: () => void chat.send_batch([{ text, skill }]),
	};
}
