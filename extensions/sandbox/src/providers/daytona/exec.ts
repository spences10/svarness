import type { ShellOptions, ShellResult } from '../../contracts.ts';
import {
	DaytonaError,
	daytona_execute_schema,
	type DaytonaApi,
} from './api.ts';

const max_output_bytes = 16 * 1024 * 1024;

const result_marker = '#svarness-result';

const base64_of = (text: string) =>
	Buffer.from(text, 'utf8').toString('base64');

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

const reply_slack_ms = 10_000;

export type Toolbox = { api: DaytonaApi; base: string };

type ExecuteBody = { command: string; cwd?: string; timeout: number };

function execute_body(
	command: string,
	cwd: string | undefined,
	timeout_ms: number | undefined,
) {
	const body: ExecuteBody = {
		command: wrap(command),
		timeout:
			timeout_ms === undefined ? 0 : Math.ceil(timeout_ms / 1000),
	};

	if (cwd) body.cwd = cwd;

	return body;
}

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
