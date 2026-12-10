import {
	validateToolArguments,
	type Tool,
	type ToolCall,
} from '@earendil-works/pi-ai';
import {
	max_output_chars,
	max_script_chars,
	type ContextStore,
	type ReplyInput,
	type ReviewRules,
} from '@svarness/core';
import {
	bounded_result,
	sandbox_place,
	tool_result,
} from './workspace-tools.ts';

export const command_tool_name = 'run_command';
export const default_timeout_seconds = 120;
export const max_timeout_seconds = 600;

// In a sandbox: what the model is told matches the sandbox runner
// (packages/sandbox/src/runner.ts), which reviews nothing.
const sandbox_description = (rules: ReviewRules) =>
	`Run a shell command with bash -c in the workspace root, inside ${sandbox_place(rules).where}: builds, tests, git, package managers. Stdout and stderr come back together with the exit code. No stdin, so commands that prompt fail or time out. A coding rule in the user's guardrails policy can block a command before it runs; the result names the rule and its reason. Commands run at once, without review, whatever the edit mode: ${sandbox_place(rules).boundary}. Your changes go back to the user as branch agents/<your name>, which they can review when you finish or later.`;

// What the model is told must match the Shell review setting.
export function command_tool(rules?: ReviewRules): Tool {
	if (rules?.sandbox)
		return {
			name: command_tool_name,
			description: sandbox_description(rules),
			parameters,
			constrainedSampling: { type: 'json_schema', strict: 'prefer' },
		};

	const review = {
		always:
			'The user reviews every command before it runs, except plain commands on their allowlist.',
		destructive:
			'Commands follow the edit mode (auto runs them at once, ask shows the user each command to approve first), except that the user also reviews in auto mode commands that may destroy work Git cannot restore: deleting or overwriting untracked, ignored or uncommitted files, git clean, hard resets, force pushes, branch and stash deletion, and database, cloud and disk deletes.',
		mode: 'Commands follow the edit mode: auto runs them at once, ask shows the user each command to approve first.',
	}[rules?.commands ?? 'mode'];

	return {
		name: command_tool_name,
		description: `Run a shell command with bash -c in the workspace root: builds, tests, git, package managers. Stdout and stderr come back together with the exit code. No stdin, so commands that prompt fail or time out. Background jobs are stopped when the command ends. Secret-looking environment variables are removed. The secrets denylist for read and list does not apply to commands; do not print secrets. A coding rule in the user's guardrails policy can block a command before it runs; the result names the rule and its reason. Never edit the policy files to get past a rule; tell the user what was blocked and ask. A command that names a policy file always needs the user's approval. ${review}`,
		parameters,
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	};
}

// One object, so the argument validator is compiled once.
const parameters: Tool['parameters'] = {
	type: 'object',
	properties: {
		command: {
			type: 'string',
			minLength: 1,
			maxLength: max_script_chars,
			description: `The command line, at most ${max_script_chars} characters.`,
		},
		timeout_seconds: {
			type: 'integer',
			minimum: 1,
			maximum: max_timeout_seconds,
			description: `Seconds before the command is stopped. Default ${default_timeout_seconds}, at most ${max_timeout_seconds}.`,
		},
	},
	required: ['command'],
	additionalProperties: false,
};

type CommandArgs = { command: string; timeout_seconds?: number };

// The arguments checked against the schema, or nothing when they fail.
function parse_args(call: ToolCall): CommandArgs | undefined {
	try {
		const args: CommandArgs = validateToolArguments(
			command_tool(),
			call,
		);

		return args.command.trim() && !args.command.includes('\0')
			? args
			: undefined;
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
			`Invalid ${command_tool_name} arguments: expected a non-empty command string and an optional timeout_seconds from 1 to ${max_timeout_seconds}.`,
			true,
		);
	const { command } = args;
	on_tool?.(command_tool_name);

	const outcome = await on_command({
		command,
		timeout_seconds: args.timeout_seconds ?? default_timeout_seconds,
	});

	// Without a sidecar, keep the end: that is where errors and summaries are.
	const output =
		context || outcome.text.length <= max_output_chars
			? outcome
			: {
					...outcome,
					text:
						'[earlier output omitted]\n' +
						outcome.text.slice(-(max_output_chars - 100)),
				};

	return bounded_result(call, output, `$ ${command}`, context);
}
