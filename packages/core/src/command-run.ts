// The run_command flow: record the command in the reply, run it, and keep
// its output tail live for display.
import {
	max_output_chars,
	type ChatMessage,
	type CommandRequest,
	type CommandResult,
	type CommandRun,
	type CommandRunner,
} from '@svarness/domain';

// How often live output reaches the reply.
const flush_ms = 100;

export const command_marker = (index: number) =>
	`\n\n::command(index=${index})\n\n`;

// One line for transcripts: what happened, never the output.
export function command_note(run: CommandRun) {
	const name = `\`${run.command.replace(/\s+/g, ' ').slice(0, 200)}\``;

	if (run.tool === 'codemode' && run.exit_code)
		return 'Codemode failed.';

	if (run.tool) return `${run.exit_code ? 'Failed' : 'Ran'} ${name}.`;

	switch (run.status) {
		// Declined and blocked: only in sessions saved while commands were
		// reviewed.
		case 'declined':
			return `Declined command ${name}.`;
		case 'blocked':
			return `Command ${name} was blocked by a rule.`;
		case 'timed_out':
			return `Command ${name} timed out.`;
		case 'stopped':
			return `Command ${name} was stopped.`;
		case 'failed':
			return `Command ${name} could not start.`;
		case 'done':
			return `Ran ${name}: exit code ${run.exit_code ?? 'none'}.`;
		default:
			return `Command ${name} did not finish.`;
	}
}

// Whether a command did not finish cleanly: any end but exit code 0.
export const command_failed = (run: CommandRun) =>
	run.status !== 'done' || run.exit_code !== 0;

// "54 commands run, 2 failed": the count a collapsed history shows, and
// what a model is told in place of the commands. Empty for none.
export function commands_summary(
	commands: readonly CommandRun[] | undefined,
) {
	if (!commands?.length) return '';
	const failed = commands.filter(command_failed).length;
	const noun = commands.length === 1 ? 'command' : 'commands';

	return `${commands.length} ${noun} run${failed ? `, ${failed} failed` : ''}`;
}

function result_text(run: CommandRun, result: CommandResult) {
	const ended =
		run.status === 'timed_out'
			? 'Timed out; the process group was stopped.'
			: `Exit code ${run.exit_code ?? 'none'}.`;

	const omitted = result.omitted
		? `[${result.omitted} earlier characters omitted]\n`
		: '';

	return `${ended}\n\n${omitted}${result.output || '(no output)'}`;
}

export type CommandFlow = {
	runner: CommandRunner;
	reply: ChatMessage;
	request: CommandRequest;
	bang?: CommandRun['bang'];
	signal: AbortSignal;
};

export function append_command(reply: ChatMessage, card: CommandRun) {
	// Read back the proxy so streamed output updates the card.
	reply.commands ??= [];
	reply.commands.push(card);

	if (!card.bang)
		reply.text += command_marker(reply.commands.length - 1);

	return reply.commands.at(-1)!;
}

export async function run_command({
	runner,
	reply,
	request,
	bang,
	signal,
}: CommandFlow): Promise<{ text: string; is_error: boolean }> {
	const run = append_command(reply, {
		...(bang && { bang }),
		command: request.command,
		cwd: runner.cwd,
		status: 'running',
		started_at: Date.now(),
		output: '',
	});

	let shown = '';
	let timer: ReturnType<typeof setTimeout> | undefined;

	try {
		const result = await runner.run(request.command, {
			timeout_ms: request.timeout_seconds * 1000,
			signal,
			on_output: (text) => {
				shown = (shown + text).slice(-max_output_chars);
				timer ??= setTimeout(() => {
					timer = undefined;
					run.output = shown;
				}, flush_ms);
			},
		});

		run.output = result.output.slice(-max_output_chars);
		run.exit_code = result.exit_code;
		run.status = 'done';

		if (result.timed_out) run.status = 'timed_out';

		if (signal.aborted) run.status = 'stopped';

		return {
			text: result_text(run, result),
			is_error: run.status !== 'done' || run.exit_code !== 0,
		};
	} catch (error) {
		run.status = signal.aborted ? 'stopped' : 'failed';
		run.error =
			error instanceof Error ? error.message : String(error);

		return {
			text: `Running the command failed: ${run.error}`,
			is_error: true,
		};
	} finally {
		clearTimeout(timer);
		record(reply, run);
		signal.throwIfAborted();
	}
}

// Telemetry keeps the command and how it ended, never its output.
function record(reply: ChatMessage, run: CommandRun) {
	run.ended_at = Date.now();

	if (run.bang) return;
	reply.telemetry ??= { requests: [], tools: [] };
	reply.telemetry.commands ??= [];
	reply.telemetry.commands.push({
		command: run.command,
		status: run.status,
		exit_code: run.exit_code ?? null,
		started_at: run.started_at ?? run.ended_at,
		ended_at: run.ended_at,
	});
}
