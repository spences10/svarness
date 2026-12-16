import { write_chunk_bytes } from '../../transfer.ts';
import type { ShellOptions, ShellResult } from '../../types.ts';
import type { Endpoint } from './api.ts';
import { wait } from './sandboxes.ts';

export const docker_cloud_output_bytes = 3 * 1024 * 1024;

const wrapper = [
	'o=$(mktemp); e=$(mktemp)',
	'sh -c "$1" >"$o" 2>"$e" </dev/null',
	'c=$?',
	'head -c "$2" "$o"; head -c "$2" "$e" >&2',
	'if [ $(wc -c <"$o") -gt "$2" ] || [ $(wc -c <"$e") -gt "$2" ]; then printf \'\\n[output cut at %s bytes]\' "$2" >&2; fi',
	'rm -f "$o" "$e"',
	'exit "$c"',
].join('\n');

const first_poll_ms = 100;
const slowest_poll_ms = 2000;

const poll_failures = 5;

export async function run_in_sandbox(
	endpoint: Endpoint,
	cwd: string,
	command: string,
	options: ShellOptions = {},
): Promise<ShellResult> {
	const { signal, timeout_ms, on_output } = options;

	signal?.throwIfAborted();

	const process_name = await endpoint.start(
		[
			'sh',
			'-c',
			wrapper,
			'sh',
			command,
			String(docker_cloud_output_bytes),
		],
		cwd,
	);

	const until =
		timeout_ms === undefined ? undefined : Date.now() + timeout_ms;

	const stdout: string[] = [];
	const stderr: string[] = [];
	let from = '0';
	let delay = first_poll_ms;
	let failures = 0;

	const result = (exit_code: number | null, timed_out: boolean) => {
		const ended = {
			stdout: stdout.join(''),
			stderr: stderr.join(''),
			exit_code,
			timed_out,
		};

		if (ended.stdout || ended.stderr)
			on_output?.(ended.stdout + ended.stderr);

		return ended;
	};

	for (;;) {
		const timed_out = until !== undefined && Date.now() > until;

		if (signal?.aborted || timed_out) {
			await endpoint.kill(process_name).catch(() => {});

			return result(null, timed_out);
		}

		const page = await endpoint
			.output(process_name, from)
			.catch((cause: unknown) => {
				if (++failures > poll_failures) throw cause;

				return null;
			});

		if (page) {
			failures = 0;

			for (const chunk of page.chunks)
				(chunk.stream === 'stderr' ? stderr : stdout).push(
					chunk.data,
				);

			if (page.next !== undefined) from = page.next;

			if (page.exit_code !== undefined)
				return result(page.exit_code, false);
		}

		await wait(delay, signal).catch(() => {});
		delay = Math.min(delay * 2, slowest_poll_ms);
	}
}

const chunks_per_exec = 12;

const upload_script =
	'p=$1; m=$2; shift 2; [ "$m" = w ] && : > "$p"; printf %s "$@" | base64 -d >> "$p"';

export async function upload(
	endpoint: Endpoint,
	path: string,
	content: Uint8Array,
	signal?: AbortSignal,
) {
	const bytes = Buffer.from(content);
	let offset = 0;
	let mode = 'w';

	do {
		signal?.throwIfAborted();
		const chunks: string[] = [];

		while (chunks.length < chunks_per_exec && offset < bytes.length) {
			chunks.push(
				bytes
					.subarray(offset, offset + write_chunk_bytes)
					.toString('base64'),
			);
			offset += write_chunk_bytes;
		}

		const result = await endpoint.exec([
			'sh',
			'-c',
			upload_script,
			'sh',
			path,
			mode,
			...chunks,
		]);

		if (result.exit_code !== 0)
			throw new Error(
				`Sandbox upload to ${path} failed: ${result.stderr.trim() || `exit ${result.exit_code}`}`,
			);

		mode = 'a';
	} while (offset < bytes.length);
}
