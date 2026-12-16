import type { Conversation } from '@svarness/core';
import type { AgentInfo, ExtensionResult } from '@svarness/domain';
import { skill_prompt } from '@svarness/model';

export const skill_prefix = 'skill:';

export function skill_command(
	chat: Conversation,
	info: AgentInfo | undefined,
	name: string,
	args: string,
): ExtensionResult {
	if (!info) throw new Error('Skills are unavailable in this mode.');

	if (!name) throw new Error(`Usage: /${skill_prefix}name [request]`);

	const skill = skill_prompt(info, name, args);
	const text = `/${skill_prefix}${name}` + (args ? ` ${args}` : '');

	// Clear the command and release the composer before starting the turn.
	return {
		kind: 'done',
		after: () => void chat.send_batch([{ text, skill }]),
	};
}
