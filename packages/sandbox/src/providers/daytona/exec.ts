// Daytona's execute returns one output stream and its own idea of the
// exit code, so each command runs inside a wrapper that reports the
// exit code, stdout and stderr itself. Ported from werker's daytona.ts
// (MIT).
import type { ShellOptions, ShellResult } from '../../types.ts';
import {
	DaytonaError,
	daytona_execute_schema,
	type DaytonaApi,
} from './api.ts';

/** The most output of each stream one command returns. */
const max_output_bytes = 16 * 1024 * 1024;

/** Separates the command's own output from what the wrapper reports. */
const result_marker = '#svarness-result';

const base64_of = (text: string) =>
	Buffer.from(text, 'utf8').toString('base64');

/**
 * The command and the wrapper both travel as base64: nothing in a
 * command can end the quoting around it.
 */
function wrap(command: string) {
	const script = [
		'o=$(mktemp); e=$(mktemp)',
		`sh -c "$(echo ${base64_of(command)} | base64 -d)" >"$o" 2>"$e" </dev/null`,
		'c=$?',
		`printf '\\n%s\\n%s\\n' '${result_marker}' "$c"`,
		`head -c ${max_output_bytes} "$o" | base64 | tr -d '\\n'; echo`,
		`head -c ${max_output_bytes} "$e" | base64 | tr -d '\\n'; echo`,
		'rm -f "$o" "$e"',
	].join('\n');

	return `sh -c 'echo ${base64_of(script)} | base64 -d | sh'`;
}

/**
 * What the wrapper reported, or null when it never got to report (the
 * command was cut off).
 */
function read_wrapped(result: string): ShellResult | null {
	const at = result.lastIndexOf(`${result_marker}\n`);

	if (at < 0) return null;

	const [code, out, err] = result
		.slice(at + result_marker.length + 1)
		.split('\n');

	if (code === undefined || !/^\d+$/.test(code)) return null;

	const stdout = Buffer.from(out ?? '', 'base64');
	const stderr = Buffer.from(err ?? '', 'base64');

	const cut =
		Math.max(stdout.length, stderr.length) >= max_output_bytes;

	return {
		stdout: stdout.toString(),
		stderr:
			stderr.toString() +
			(cut ? `\n[output cut at ${max_output_bytes} bytes]` : ''),
		exit_code: Number(code),
		timed_out: false,
	};
}

/** Margin for the reply after Daytona's own command timeout. */
const reply_slack_ms = 10_000;

/** One sandbox's toolbox. */
export type Toolbox = { api: DaytonaApi; base: string };

/** What svarness sends to the toolbox's `POST /process/execute`. */
type ExecuteBody = { command: string; cwd?: string; timeout: number };

function execute_body(
	command: string,
	cwd: string | undefined,
	timeout_ms: number | undefined,
) {
	const body: ExecuteBody = {
		command: wrap(command),
		// Seconds; 0 is no limit. Daytona ends the command at it.
		timeout:
			timeout_ms === undefined ? 0 : Math.ceil(timeout_ms / 1000),
	};

	if (cwd) body.cwd = cwd;

	return body;
}

/**
 * Runs `command` with `sh -c` in `cwd`. svarness stops waiting a little
 * after `timeout_ms`, and when `signal` aborts; the command itself runs
 * on until Daytona's timeout.
 */
export async function daytona_exec(
	{ api, base }: Toolbox,
	cwd: string | undefined,
	command: string,
	{ signal, timeout_ms, on_output }: ShellOptions = {},
): Promise<ShellResult> {
	const deadline =
		timeout_ms === undefined
			? undefined
			: AbortSignal.timeout(timeout_ms + reply_slack_ms);

	const signals = [signal, deadline].filter(
		(item) => item !== undefined,
	);

	const reply = await api
		.request('POST', '/process/execute', daytona_execute_schema, {
			base,
			signal: signals.length ? AbortSignal.any(signals) : undefined,
			no_idle_timeout: true,
			body: execute_body(command, cwd, timeout_ms),
		})
		.catch((cause: unknown) => {
			if (signal?.aborted) throw cause;

			// Daytona ends the command at its own timeout and answers
			// 408, which arrives before svarness's reply deadline.
			if (
				deadline?.aborted ||
				(cause instanceof DaytonaError && cause.status === 408)
			)
				return null;

			throw cause;
		});

	const result = read_wrapped(reply?.result ?? '');

	if (result) {
		on_output?.(result.stdout + result.stderr);

		return result;
	}

	// The wrapper never reported: Daytona ended the command at its
	// timeout, or the wrapper could not start.
	if (timeout_ms !== undefined)
		return {
			stdout: '',
			stderr: reply?.result ?? '',
			exit_code: null,
			timed_out: true,
		};

	return {
		stdout: '',
		stderr: reply?.result ?? '',
		exit_code: reply?.exitCode || reply?.code || 1,
		timed_out: false,
	};
}
