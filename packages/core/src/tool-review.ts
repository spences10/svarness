// An extension tool's call that waits for review in ask mode. It uses the
// same card and review panel as a shell command: a CommandRun with `tool`
// set.
import { command_marker, type Decision } from './command-run.ts';
import type { CommandRun } from './command-contracts.ts';
import type { ChatMessage } from './contracts.ts';
import type { ExtraToolResult, JsonObject } from './extra-tools.ts';
import { max_output_chars } from './limits.ts';

export type ToolReviewFlow = {
	reply: ChatMessage;
	name: string;
	args: JsonObject;
	// Why it is reviewed, shown to the user.
	reason: string;
	signal: AbortSignal;
	wait: () => Promise<Decision>;
};

// Puts the call in the reply as pending and waits for the user. `declined`
// is the result for the model when the user said no; otherwise the call
// may run, and `finish` records how it went.
export async function review_tool_call({
	reply,
	name,
	args,
	reason,
	signal,
	wait,
}: ToolReviewFlow): Promise<{
	declined?: ExtraToolResult;
	finish(result: ExtraToolResult): void;
}> {
	const command = `${name} ${JSON.stringify(args, null, 2)}`;

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.commands ??= [];
	reply.commands.push({
		command,
		cwd: '',
		tool: name,
		status: 'pending',
		reason,
		asked_at: Date.now(),
		output: '',
	});
	const run: CommandRun = reply.commands.at(-1)!;
	reply.text += command_marker(reply.commands.length - 1);

	if (!(await wait()).approve) {
		run.status = 'declined';
		run.ended_at = Date.now();
		signal.throwIfAborted();

		return {
			declined: {
				text: `The user declined to call ${name}. It did not run. Ask what they want instead of retrying the same call.`,
				is_error: true,
			},
			finish() {},
		};
	}

	run.status = 'running';
	run.started_at = Date.now();

	return {
		finish(result) {
			run.output = result.text.slice(-max_output_chars);
			run.exit_code = result.is_error ? 1 : 0;
			run.status = 'done';
			run.ended_at = Date.now();
		},
	};
}
