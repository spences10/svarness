import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import {
	max_output_chars,
	max_script_chars,
	max_view_data_bytes,
	ToolFailure,
	type WorkspaceTools,
} from '@svarness/core';

const max_workspace_calls = 16;
const max_workers = 2;

let executions = 0,
	workers = 0;

export function bounded_output(value: string) {
	const marker = '\n[output truncated]';

	return value.length <= max_output_chars
		? value
		: value.slice(0, max_script_chars - marker.length) + marker;
}

function tool_path(args: unknown, optional: boolean) {
	if (args === undefined && optional) return '.';

	if (
		!args ||
		typeof args !== 'object' ||
		Array.isArray(args) ||
		Object.keys(args).some((key) => key !== 'path')
	) {
		throw new ToolFailure(
			"Pass one object with a path, as in tools.read({path:'README.md'}) or tools.list({path:'.'}).",
		);
	}

	if (!('path' in args) && optional) return '.';

	if (!('path' in args) || typeof args.path !== 'string')
		throw new ToolFailure('Expected path to be a string.');

	return args.path;
}

// Runs `code` in the sandbox and resolves to its printed output and return
// value. Throws on a sandbox error, a limit or an abort.
async function execute(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
): Promise<{ output: string[]; value: unknown }> {
	signal.throwIfAborted();

	if (typeof code !== 'string' || code.length > max_script_chars)
		throw new ToolFailure(
			`Expected JavaScript of at most ${max_script_chars} characters.`,
		);
	const busy = 'Codemode busy (two concurrent workers maximum).';

	if (executions >= max_workers || workers >= max_workers)
		throw new ToolFailure(busy);
	const quota = new AbortController();

	let calls = 0,
		exited: Promise<void> | undefined;

	const sandbox = new CodemodeSandbox({
		timeoutMs: 2_000,
		memoryLimitBytes: 16 * 1024 * 1024,
		// A terminated Bun worker may outlive its result. Count it until its actual exit.
		onWorkerStarted(done) {
			exited = done;
		},
		acquireWorker() {
			if (workers >= max_workers) throw new ToolFailure(busy);
			workers++;

			return () => {
				workers--;
			};
		},
		tools: (['read', 'list'] as const).map((name) => ({
			name,
			execute(args, context) {
				if (++calls > max_workspace_calls) {
					quota.abort(
						new ToolFailure(
							`Codemode exceeded ${max_workspace_calls} workspace calls. Read fewer files in one call, or use run_command for bulk work.`,
						),
					);
					quota.signal.throwIfAborted();
				}

				return files[name](
					tool_path(args, name === 'list'),
					context.signal,
				);
			},
		})),
	});

	executions++;

	try {
		const result = await sandbox.execute(code, {
			signal: AbortSignal.any([signal, quota.signal]),
		});

		signal.throwIfAborted();
		quota.signal.throwIfAborted();

		if (!result.ok)
			throw new ToolFailure(
				bounded_output(
					`Codemode ${result.error.kind}: ${result.error.message}`,
				),
			);

		return {
			output: result.output.map((item) =>
				item.type === 'text' ? item.text : '[image output omitted]',
			),
			value: result.value,
		};
	} finally {
		try {
			await sandbox.close();

			// Usually termination completes within a few ms. Give sequential invocations a
			// fresh slot, without hanging on a non-interruptible VM built-in.
			if (exited) {
				let timer: ReturnType<typeof setTimeout> | undefined;

				try {
					await Promise.race([
						exited,
						new Promise<void>((resolve) => {
							timer = setTimeout(resolve, 100);
						}),
					]);
				} finally {
					clearTimeout(timer);
				}
			}
		} finally {
			executions--;
		}
	}
}

export async function run_codemode(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
) {
	const { output, value } = await execute(files, code, signal);

	if (value !== undefined)
		output.push(
			typeof value === 'string' ? value : JSON.stringify(value),
		);

	return bounded_output(output.join('\n') || '(no output)');
}

const max_data_depth = 32;

// Throws unless `value` is plain JSON: null, booleans, finite numbers,
// strings, arrays and plain objects, at most max_data_depth deep.
function check_json(value: unknown, depth = 0): void {
	if (depth > max_data_depth)
		throw new Error(
			`View data is nested deeper than ${max_data_depth}.`,
		);

	if (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean'
	)
		return;

	if (typeof value === 'number') {
		if (!Number.isFinite(value))
			throw new Error('View data numbers must be finite.');

		return;
	}

	if (Array.isArray(value)) {
		for (const item of value) check_json(item, depth + 1);

		return;
	}

	if (typeof value === 'object') {
		const proto = Object.getPrototypeOf(value);

		if (proto !== Object.prototype && proto !== null)
			throw new Error(
				'View data must be plain JSON objects and arrays.',
			);

		for (const item of Object.values(value))
			check_json(item, depth + 1);

		return;
	}

	throw new Error(`View data cannot hold a ${typeof value}.`);
}

// Runs a view script with the codemode limits and resolves to its return
// value as a fresh JSON copy, at most max_view_data_bytes serialized.
export async function run_view_script(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
): Promise<unknown> {
	const { value } = await execute(files, code, signal);

	if (value === undefined)
		throw new Error('The view script must return a JSON value.');
	check_json(value);
	const json = JSON.stringify(value);

	if (Buffer.byteLength(json) > max_view_data_bytes)
		throw new Error(
			`View data is larger than ${max_view_data_bytes} bytes.`,
		);

	return JSON.parse(json);
}
