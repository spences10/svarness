// What runs after a turn that changed files: the check command the user
// set, then what extensions report about the changed files.
import type {
	ChatMessage,
	Checker,
	TurnOutcome,
} from './contracts.ts';
import { check_marker } from './markers.ts';

// Markdown about the files a turn changed, or undefined for nothing to say.
export type ChangeReporter = (
	files: readonly string[],
	signal: AbortSignal,
) => Promise<string | undefined>;

export type TurnChecks = {
	// The check command, read when the turn ends.
	check: () => readonly string[] | undefined;
	checker?: Checker;
	report?: ChangeReporter;
	// Told how the check ended, even when its turn was stopped.
	on_check?: (outcome: TurnCheck) => void;
};

export type TurnCheck = Extract<TurnOutcome, { type: 'check' }>;

// The paths of the changes that were applied, each once.
export const applied_paths = (replies: readonly ChatMessage[]) => [
	...new Set(
		replies.flatMap(
			(reply) =>
				reply.changes
					?.filter((change) => change.status === 'applied')
					.map((change) => change.path) ?? [],
		),
	),
];

// Runs the check and the report for a turn that applied changes, adding
// what they say to the reply. `checking` says the turn is busy with them.
export async function run_turn_checks(
	{ check, checker, report, on_check }: TurnChecks,
	files: readonly string[],
	reply: ChatMessage,
	signal: AbortSignal,
	live: () => boolean,
	checking: () => void,
) {
	const argv = check();
	const run_check = !!argv?.length && !!checker;

	if (!files.length || signal.aborted || !(run_check || report))
		return;
	checking();

	if (run_check)
		await checked(checker, argv, reply, signal, live, on_check);

	if (!report || !live() || signal.aborted) return;

	try {
		const text = (await report(files, signal))?.trim();

		if (text && live() && !signal.aborted) paragraph(reply, text);
	} catch (error) {
		if (live() && !signal.aborted)
			paragraph(
				reply,
				`Reporting on the changed files failed: ${error instanceof Error ? error.message : String(error)}`,
			);
	}
}

// Adds a paragraph to the reply's text.
function paragraph(reply: ChatMessage, text: string) {
	const gap =
		!reply.text || reply.text.endsWith('\n\n') ? '' : '\n\n';

	reply.text += `${gap}${text}\n\n`;
}

// An aborted check has no verdict; otherwise only exit code 0 passes.
function check_status(exit_code: number | null, signal: AbortSignal) {
	if (signal.aborted) return 'aborted';

	return exit_code === 0 ? 'passed' : 'failed';
}

async function checked(
	checker: Checker,
	argv: readonly string[],
	reply: ChatMessage,
	signal: AbortSignal,
	live: () => boolean,
	on_check?: (outcome: TurnCheck) => void,
) {
	const started_at = Date.now();

	const told = (result: {
		command: string;
		exitCode: number | null;
		output: string;
	}) =>
		on_check?.({
			type: 'check',
			command: result.command,
			status: check_status(result.exitCode, signal),
			exit_code: result.exitCode,
			started_at,
			ended_at: Date.now(),
			output: result.output,
		});

	try {
		const result = await checker(argv, signal);

		told(result);

		if (live()) {
			reply.check = result;
			reply.text += check_marker;
		}
	} catch (error) {
		const result = {
			command: argv.join(' '),
			exitCode: null,
			output: error instanceof Error ? error.message : String(error),
		};

		told(result);

		if (live() && !signal.aborted) {
			reply.check = result;
			reply.text += check_marker;
		}
	}
}
