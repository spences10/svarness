// The run_command flow: record the command in the reply, wait for review
// when one is due, run it, and keep its output tail live for display.
import type {
	ChatMessage,
	CommandRequest,
	CommandResult,
	CommandRun,
	CommandRunner,
	Mode,
	ReviewRules,
} from './contracts.ts';
import { max_output_chars } from './limits.ts';

export type Decision =
	| { approve: true; after?: string }
	| { approve: false };

// Resolves with the user's decision, handed out through `hold`; a stopped
// turn declines.
export const await_decision = (
	signal: AbortSignal,
	hold: (decide: (decision: Decision) => void) => void,
) =>
	new Promise<Decision>((resolve) => {
		hold(resolve);
		signal.addEventListener('abort', () =>
			resolve({ approve: false }),
		);
	});

// How often live output reaches the reply.
const flush_ms = 100;

export const command_marker = (index: number) =>
	`\n\n::command(index=${index})\n\n`;

// Why a command waits for review, or nothing when it runs at once.
async function review_reason(
	mode: Mode,
	rules: ReviewRules | undefined,
	runner: CommandRunner,
	command: string,
) {
	if (rules?.sandbox) return undefined;
	const always = runner.always_review?.(command);

	if (always) return always;

	if (mode === 'ask') return 'Edit mode is Ask first';

	if (rules?.commands === 'always' && !runner.allowlisted(command))
		return 'Shell review is Always review';

	if (rules?.commands !== 'destructive') return undefined;
	const rule = await runner.destructive?.(command);

	return rule && `Shell review is Review destructive: ${rule}`;
}

// One line for transcripts: what happened, never the output.
export function command_note(run: CommandRun) {
	const name = `\`${run.command.replace(/\s+/g, ' ').slice(0, 200)}\``;

	switch (run.status) {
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

const marker_line = /^::command\(index=(\d+)\)[ \t]*$/gm;

// Replaces each command marker with its note, once per command; markers
// for commands that do not exist go. Returns the notes of commands with
// no marker, for the end of the transcript.
export function note_commands(
	text: string,
	commands: readonly CommandRun[] | undefined,
) {
	const noted = new Set<number>();

	const body = text.replace(marker_line, (_, index: string) => {
		const run = commands?.[Number(index)];

		if (!run || noted.has(Number(index))) return '';
		noted.add(Number(index));

		return `_${command_note(run)}_`;
	});

	const rest = (commands ?? []).flatMap((run, i) =>
		noted.has(i) ? [] : [command_note(run)],
	);

	return { body, rest };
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
	signal: AbortSignal;
	// Decide whether the command waits for review.
	mode: Mode;
	rules?: ReviewRules;
	wait: () => Promise<Decision>;
};

export async function run_command({
	runner,
	reply,
	request,
	signal,
	mode,
	rules,
	wait,
}: CommandFlow): Promise<{ text: string; is_error: boolean }> {
	const blocked = runner.blocked?.(request.command);

	if (blocked)
		return refuse(reply, request.command, runner.cwd, blocked);

	const reason = await review_reason(
		mode,
		rules,
		runner,
		request.command,
	);

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.commands ??= [];
	reply.commands.push({
		command: request.command,
		cwd: runner.cwd,
		status: reason ? 'pending' : 'running',
		...(reason && { reason, asked_at: Date.now() }),
		output: '',
	});
	const run = reply.commands.at(-1)!;
	reply.text += command_marker(reply.commands.length - 1);

	if (reason && !(await wait()).approve) {
		run.status = 'declined';
		record(reply, run);
		signal.throwIfAborted();

		return {
			text: `The user declined to run \`${request.command}\`. Nothing ran. Ask what they want instead of retrying the same command.`,
			is_error: true,
		};
	}

	run.status = 'running';
	run.started_at = Date.now();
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

// What the model is told after a coding rule blocks a call.
export const rule_advice =
	"The rule is the user's: do not edit the guardrails policy files to get around it. Tell the user what was blocked and ask how they want to go on.";

// A command a coding rule stops: shown as blocked, never run.
function refuse(
	reply: ChatMessage,
	command: string,
	cwd: string,
	error: string,
) {
	reply.commands ??= [];
	reply.commands.push({
		command,
		cwd,
		status: 'blocked',
		error,
		output: '',
	});
	reply.text += command_marker(reply.commands.length - 1);
	record(reply, reply.commands.at(-1)!);

	return {
		text: `Blocked by a rule: \`${command}\` did not run. ${error} ${rule_advice}`,
		is_error: true,
	};
}

// Telemetry keeps the command and how it ended, never its output.
function record(reply: ChatMessage, run: CommandRun) {
	run.ended_at = Date.now();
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
