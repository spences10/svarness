import {
	validateToolArguments,
	type ToolCall,
} from '@earendil-works/pi-ai';
import type {
	CommandRequest,
	ContextStore,
	ReplyInput,
	ToolDisplay,
} from '@svarness/domain';
import { define_tool } from './definition.ts';
import {
	invalid_args,
	preview_limit,
	tool_result,
} from './result.ts';

export const command_tool_name = 'run_command';

// Larger delays overflow Node timers and fire almost immediately.
const max_timer_seconds = 2_147_483_647 / 1000;

export const command_tool = define_tool(
	command_tool_name,
	'Run a shell command with bash -c in the workspace root. Returns exit status and combined stdout/stderr. Long output shows the end and where to retrieve more. Use codemode to filter large logs or diffs locally. No stdin. Redirect output for long-running background jobs.',
	{
		command: {
			type: 'string',
			description: 'The shell command to execute.',
		},
		timeout_seconds: {
			type: 'number',
			description: 'Optional timeout in seconds. No default timeout.',
		},
	},
	['command'],
);

export function command_preview(text: string, context: ContextStore) {
	// The runner separates exit status and any log path from stdout/stderr.
	const separator = text.indexOf('\n\n');

	const start =
		separator >= 0 && separator < preview_limit ? separator + 2 : 0;

	if (text.length - start <= preview_limit) return text;

	const { id, chunks } = context.capture({
		tool: command_tool_name,
		summary: command_tool_name,
		text,
	});

	const receipt = `[Showing the end. Saved as context source ${id} in ${chunks} chunks. Use context_search or context_get.]`;
	// Skip the low surrogate if the start falls inside a character.
	const cut = text.length - preview_limit;

	const preview = text.slice(
		text.codePointAt(cut - 1)! > 0xffff ? cut + 1 : cut,
	);

	return `${text.slice(0, start)}${receipt}\n${preview}`;
}

function parse_args(call: ToolCall): CommandRequest | undefined {
	try {
		const args: CommandRequest = validateToolArguments(
			command_tool,
			call,
		);

		const seconds = args.timeout_seconds;

		if (
			seconds === undefined ||
			(seconds > 0 && seconds <= max_timer_seconds)
		)
			return args;
	} catch {
		return undefined;
	}
}

export async function run_command_call(
	call: ToolCall,
	on_command: NonNullable<ReplyInput['on_command']>,
	{
		signal,
		context,
		full_text,
	}: ReplyInput & { full_text?: boolean },
	display: ToolDisplay,
	on_tool: (name: string) => void,
) {
	const args = parse_args(call);

	if (!args)
		return invalid_args(
			call,
			`expected a command string and an optional positive timeout_seconds up to ${max_timer_seconds}`,
		);
	on_tool(command_tool_name);

	const outcome = await on_command(args, signal);
	display.exit_code = outcome.exit_code;

	const text =
		context || full_text
			? (outcome.unpaged_text ?? outcome.text)
			: outcome.text;

	return tool_result(call, text, outcome.is_error);
}
