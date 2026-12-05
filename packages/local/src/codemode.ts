import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import type { WorkspaceTools } from '@sth/core';

const max_chars = 16_384;
const max_calls = 16;
const max_workers = 2;
let executions = 0,
	workers = 0;

export function bounded_output(value: string) {
	const marker = '\n[output truncated]';
	return value.length <= max_chars
		? value
		: value.slice(0, max_chars - marker.length) + marker;
}

function tool_path(args: unknown, optional: boolean) {
	if (args === undefined && optional) return '.';
	if (
		!args ||
		typeof args !== 'object' ||
		Array.isArray(args) ||
		Object.keys(args).some((key) => key !== 'path')
	) {
		throw new Error('Expected a workspace path in {path}.');
	}
	if (!('path' in args) && optional) return '.';
	if (!('path' in args) || typeof args.path !== 'string')
		throw new Error('Expected a string path.');
	return args.path;
}

export async function run_codemode(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
) {
	signal.throwIfAborted();
	if (typeof code !== 'string' || code.length > max_chars)
		throw new Error(
			`Expected JavaScript of at most ${max_chars} characters.`,
		);
	const busy = 'Codemode busy (two concurrent workers maximum).';
	if (executions >= max_workers || workers >= max_workers)
		throw new Error(busy);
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
			if (workers >= max_workers) throw new Error(busy);
			workers++;
			return () => {
				workers--;
			};
		},
		tools: (['read', 'list'] as const).map((name) => ({
			name,
			execute(args, context) {
				if (++calls > max_calls) {
					quota.abort(
						new Error(
							`Codemode exceeded ${max_calls} workspace calls.`,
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
			throw new Error(
				bounded_output(
					`Codemode ${result.error.kind}: ${result.error.message}`,
				),
			);
		const output = result.output.map((item) =>
			item.type === 'text' ? item.text : '[image output omitted]',
		);
		if (result.value !== undefined)
			output.push(
				typeof result.value === 'string'
					? result.value
					: JSON.stringify(result.value),
			);
		return bounded_output(output.join('\n') || '(no output)');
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
