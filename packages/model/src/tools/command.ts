import {
	validateToolArguments,
	type Tool,
	type ToolCall,
} from '@earendil-works/pi-ai';
import type {
	CommandRequest,
	ContextStore,
	ReplyInput,
} from '@svarness/domain';
import { bounded_result, tool_result } from './workspace.ts';

export const command_tool_name = 'run_command';

// Larger delays overflow Node timers and fire almost immediately.
const max_timer_seconds = 2_147_483_647 / 1000;

const parameters: Tool['parameters'] = {
	type: 'object',
	properties: {
		command: {
			type: 'string',
			description: 'The shell command to execute.',
		},
		timeout_seconds: {
			type: 'number',
			description: 'Optional timeout in seconds. No default timeout.',
		},
	},
	required: ['command'],
	additionalProperties: false,
};

export const command_tool: Tool = {
	name: command_tool_name,
	description:
		'Run a shell command with bash -c in the workspace root. Stdout and stderr come back together with the exit code. No stdin. Redirect output for long-running background jobs.',
	parameters,
	constrainedSampling: { type: 'json_schema', strict: 'prefer' },
};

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
	on_tool?: (name: string) => void,
	context?: ContextStore,
) {
	const args = parse_args(call);

	if (!args)
		return tool_result(
			call,
			`Invalid ${command_tool_name} arguments: expected a command string and an optional positive timeout_seconds up to ${max_timer_seconds}.`,
			true,
		);
	on_tool?.(command_tool_name);

	const outcome = await on_command(args);

	return bounded_result(call, outcome, `$ ${args.command}`, context);
}
