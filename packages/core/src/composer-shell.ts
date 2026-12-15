import {
	default_timeout_seconds,
	type ChatMessage,
	type CommandRunner,
} from '@svarness/domain';
import { run_command } from './command-run.ts';

// Local commands have a position in the display, never a position in the
// conversation. No model, compaction, session writer or search sees them.
export type LocalCommand = { at: number; message: ChatMessage };

export function with_local_commands(
	messages: ChatMessage[],
	local: LocalCommand[],
) {
	if (!local.length) return messages;
	const shown: ChatMessage[] = [];
	let from = 0;

	for (const { at, message } of local) {
		shown.push(...messages.slice(from, at), message);
		from = at;
	}

	return shown.concat(messages.slice(from));
}

// The hint and execution must agree, including while the prefix stands alone.
export function shell_prefix(draft: string) {
	const text = draft.trimStart();

	if (text.startsWith('!!')) return '!!';

	if (text.startsWith('!')) return '!';
}

// Only explicit composer submissions reach this path. Never interpret a
// prompt, an agent message or a restored transcript as a shell request.
export async function composer_shell(
	text: string,
	runner: CommandRunner,
	messages: ChatMessage[],
	local: LocalCommand[],
	signal: AbortSignal,
) {
	const bang = shell_prefix(text);
	const command = text.trimStart().slice(bang?.length).trim();

	if (!bang || !command)
		throw new Error('Enter a shell command after ! or !!.');
	const message: ChatMessage = { role: 'user', text };

	if (bang === '!!') local.push({ at: messages.length, message });
	else messages.push(message);

	// Read back the reactive message to stream output to its command card.
	const reply =
		bang === '!!' ? local.at(-1)!.message : messages.at(-1)!;

	await run_command({
		runner,
		reply,
		bang,
		signal,
		request: { command, timeout_seconds: default_timeout_seconds },
	});
}
