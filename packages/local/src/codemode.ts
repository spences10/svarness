import {
	CodemodeSandbox,
	renderToolSample,
	type CodemodeJsonSchema,
	type CodemodeTool,
} from '@earendil-works/pi-codemode';
import { ToolFailure } from '@svarness/core';
import {
	max_output_chars,
	max_script_chars,
	max_view_data_bytes,
	type ExtraTool,
	type JsonObject,
	type WorkspaceTools,
} from '@svarness/domain';

type ScriptTrace = Parameters<WorkspaceTools['codemode']>[3];

const max_tool_calls = 16;
const max_workers = 2;

// How long a script may run. Time it waits on an extension tool, such as
// an MCP call, does not count.
const max_script_ms = 2_000;

let executions = 0,
	workers = 0;

export function bounded_output(value: string) {
	const marker = '\n[output truncated]';

	return value.length <= max_output_chars
		? value
		: value.slice(0, max_output_chars - marker.length) + marker;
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

// The script's deadline: calls `expired` once the script has run for
// max_script_ms, not counting the time it waits on extension tools.
function script_clock(expired: () => void) {
	let left = max_script_ms,
		since = Date.now(),
		waiting = 0,
		timer = setTimeout(expired, left);

	return {
		wait: async <T>(run: () => Promise<T>): Promise<T> => {
			if (waiting++ === 0) {
				clearTimeout(timer);
				left -= Date.now() - since;
			}

			try {
				return await run();
			} finally {
				if (--waiting === 0) {
					since = Date.now();
					timer = setTimeout(expired, Math.max(0, left));
				}
			}
		},
		stop: () => clearTimeout(timer),
	};
}

const is_object = (value: unknown): value is JsonObject =>
	!!value && typeof value === 'object' && !Array.isArray(value);

// An extension tool as a script calls it: one object of arguments; resolves
// to the result text, with a placeholder line per image, and rejects with
// it when the tool fails. `count` counts the call against the limit,
// `wait` stops the clock meanwhile.
function script_tool(
	tool: ExtraTool,
	count: () => void,
	wait: <T>(run: () => Promise<T>) => Promise<T>,
): CodemodeTool {
	return {
		name: tool.name,
		description: tool.description,
		// SAFETY: an extension declares a JSON Schema object.
		inputSchema: tool.parameters as CodemodeJsonSchema,
		outputSchema: { type: 'string' },
		async execute(args, context) {
			count();

			if (args !== undefined && !is_object(args))
				throw new ToolFailure(
					`Pass one object of arguments to tools.${tool.name}.`,
				);

			const result = await wait(() =>
				tool.run(args ?? {}, context.signal),
			);

			const text = [
				result.text,
				...(result.images ?? []).map(
					(image) => `[image ${image.mime}: not passed to scripts]`,
				),
			]
				.filter(Boolean)
				.join('\n');

			if (result.is_error) throw new ToolFailure(text);

			return text;
		},
	};
}

// describeTool(name) in a script: the tool's description and declaration.
const describe_global = (
	tools: readonly CodemodeTool[],
): CodemodeTool => ({
	name: 'describeTool',
	execute: (name) => {
		const tool = tools.find((t) => t.name === name);

		return tool && renderToolSample(tool);
	},
});

// The sandbox aborts unawaited calls when a script exits. Never report
// their eventual completion as work done by a later script.
function traced_tool(
	tool: CodemodeTool,
	trace: NonNullable<ScriptTrace>,
): CodemodeTool {
	return {
		...tool,
		async execute(args, context) {
			let finish: ReturnType<typeof trace>;

			try {
				if (!context.signal.aborted) finish = trace(tool.name);
			} catch {
				// Trace failures must not change what runs or what the script sees.
				return tool.execute(args, context);
			}

			let failed = true;

			try {
				const value = await tool.execute(args, context);
				failed = false;

				return value;
			} finally {
				try {
					if (!context.signal.aborted) finish?.(failed);
				} catch {
					// Never replace the tool's result or error with a trace error.
				}
			}
		},
	};
}

// The tools one script calls, and the clock that is its deadline. Past
// the call limit or the deadline, `quota` aborts with the reason.
function sandbox_tools(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	extra: readonly ExtraTool[],
	quota: AbortController,
) {
	let calls = 0;

	const clock = script_clock(() =>
		quota.abort(
			new ToolFailure(
				`Codemode timeout: the script ran for more than ${max_script_ms} ms.`,
			),
		),
	);

	const count = () => {
		if (++calls <= max_tool_calls) return;
		quota.abort(
			new ToolFailure(
				`Codemode exceeded ${max_tool_calls} tool calls. Read fewer files in one call, or use run_command for bulk work.`,
			),
		);
		quota.signal.throwIfAborted();
	};

	const tools = [
		...(['read', 'list'] as const).map((name): CodemodeTool => ({
			name,
			execute: (args, context) => {
				count();

				return files[name](
					tool_path(args, name === 'list'),
					context.signal,
				);
			},
		})),
		...extra.flatMap((tool) =>
			tool.name === 'read' || tool.name === 'list'
				? []
				: [script_tool(tool, count, clock.wait)],
		),
	];

	return { tools, clock };
}

// Runs `code` in the sandbox and resolves to its printed output and return
// value. Throws on a sandbox error, a limit or an abort. `extra` are the
// extension tools the script may call besides read and list.
async function execute(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
	extra: readonly ExtraTool[] = [],
	trace?: ScriptTrace,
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
	let exited: Promise<void> | undefined;
	const { tools, clock } = sandbox_tools(files, extra, quota);

	const sandbox = new CodemodeSandbox({
		// The clock above is the deadline.
		timeoutMs: Infinity,
		memoryLimitBytes: 16 * 1024 * 1024,
		// A terminated worker may outlive its result. Count it until its actual exit.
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
		tools: trace
			? tools.map((tool) => traced_tool(tool, trace))
			: tools,
		globals: extra.length > 0 ? [describe_global(tools)] : [],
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
		clock.stop();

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
	tools?: readonly ExtraTool[],
	trace?: ScriptTrace,
) {
	const { output, value } = await execute(
		files,
		code,
		signal,
		tools,
		trace,
	);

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
