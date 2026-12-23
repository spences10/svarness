import {
	CodemodeSandbox,
	renderToolSample,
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

const max_workers = 2;
const max_view_calls = 16;
const max_view_ms = 2_000;

let executions = 0,
	workers = 0;

const waiting = new Set<() => void>();

function released() {
	for (const wake of waiting) wake();
	waiting.clear();
}

function next_release(signal: AbortSignal) {
	const { promise, resolve } = Promise.withResolvers<void>();
	waiting.add(resolve);
	signal.addEventListener('abort', () => resolve(), { once: true });

	return promise;
}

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

const is_object = (value: unknown): value is JsonObject =>
	!!value && typeof value === 'object' && !Array.isArray(value);

function script_tool(tool: ExtraTool): CodemodeTool {
	return {
		name: tool.name,
		description: tool.description,
		inputSchema: tool.parameters,
		outputSchema: { type: 'string' },
		async execute(args, context) {
			if (args !== undefined && !is_object(args))
				throw new ToolFailure(
					`Pass one object of arguments to tools.${tool.name}.`,
				);

			const result = await tool.run(args ?? {}, context.signal);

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

const describe_global = (
	tools: readonly CodemodeTool[],
): CodemodeTool => ({
	name: 'describeTool',
	execute: (name) => {
		const tool = tools.find((t) => t.name === name);

		return tool && renderToolSample(tool);
	},
});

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
				} catch {}
			}
		},
	};
}

function read_tools(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	quota?: AbortController,
) {
	let calls = 0;

	return (['read', 'list'] as const).map((name): CodemodeTool => ({
		name,
		execute: (args, context) => {
			if (quota && ++calls > max_view_calls) {
				quota.abort(
					new ToolFailure(
						`View exceeded ${max_view_calls} file calls.`,
					),
				);
				quota.signal.throwIfAborted();
			}

			return files[name](
				tool_path(args, name === 'list'),
				context.signal,
			);
		},
	}));
}

async function execute(
	code: string,
	signal: AbortSignal,
	tools: CodemodeTool[],
	limits = {
		timeoutMs: Infinity,
		memoryLimitBytes: 256 * 1024 * 1024,
	},
): Promise<{ output: string[]; value: unknown }> {
	signal.throwIfAborted();

	// Agents share the workers, so a script waits for a free one. Nothing
	// may be awaited between this check and taking the place below.
	while (executions >= max_workers || workers >= max_workers) {
		await next_release(signal);
		signal.throwIfAborted();
	}

	let exited: Promise<void> | undefined;

	const sandbox = new CodemodeSandbox({
		...limits,
		onWorkerStarted(done) {
			exited = done;
		},
		acquireWorker() {
			workers++;

			return () => {
				workers--;
				released();
			};
		},
		tools,
		globals: [describe_global(tools)],
	});

	executions++;

	try {
		const result = await sandbox.execute(code, { signal });

		signal.throwIfAborted();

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
			released();
		}
	}
}

export async function run_codemode(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
	extra: readonly ExtraTool[] = [],
	trace?: ScriptTrace,
) {
	// The model supplies dispatched read/list calls; standalone runs use the bound files.
	const tools = [
		...read_tools(files).filter(
			({ name }) => !extra.some((tool) => tool.name === name),
		),
		...extra.map(script_tool),
	];

	const { output, value } = await execute(
		code,
		signal,
		trace ? tools.map((tool) => traced_tool(tool, trace)) : tools,
	);

	if (value !== undefined)
		output.push(
			typeof value === 'string' ? value : JSON.stringify(value),
		);

	return output.join('\n') || '(no output)';
}

const max_data_depth = 32;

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

export async function run_view_script(
	files: Pick<WorkspaceTools, 'read' | 'list'>,
	code: string,
	signal: AbortSignal,
): Promise<unknown> {
	if (code.length > max_script_chars)
		throw new ToolFailure(
			`Expected JavaScript of at most ${max_script_chars} characters.`,
		);

	const quota = new AbortController();

	const { value } = await execute(
		code,
		AbortSignal.any([signal, quota.signal]),
		read_tools(files, quota),
		{ timeoutMs: max_view_ms, memoryLimitBytes: 16 * 1024 * 1024 },
	);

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
