import {
	validateToolArguments,
	type ToolCall,
} from '@earendil-works/pi-ai';
import {
	read_page_bytes,
	read_page_lines,
	type CommandRequest,
	type ReplyInput,
	type ToolDisplay,
} from '@svarness/domain';
import { define_tool } from './definition.ts';
import { invalid_args, tool_result } from './result.ts';

export const command_tool_name = 'run_command';

// Larger delays overflow Node timers and fire almost immediately.
const max_timer_seconds = 2_147_483_647 / 1000;

export const command_tool = define_tool(
	command_tool_name,
	`Run a shell command with bash -c in the workspace root. Stdout and stderr come back together with the exit code. Long output is cut to its last ${read_page_lines} lines or ${read_page_bytes / 1024} KiB and saved in full. No stdin. Redirect output for long-running background jobs.`,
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
	{ signal, context }: ReplyInput,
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

	const { full_output, is_error } = outcome;
	let { text } = outcome;

	if (full_output !== undefined && context) {
		const { id, chunks } = context.capture({
			tool: command_tool_name,
			summary: `$ ${args.command}`.slice(0, 200),
			text: full_output,
		});

		text += `\n\n[Full output: context source ${id} in ${chunks} chunks. Use context_search or context_get.]`;
	}

	return tool_result(call, text, is_error);
}
