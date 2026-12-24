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

const worker_wait_ms = 60_000;

let active = 0;
const waiting: (() => void)[] = [];

function admit_scripts() {
	while (waiting.length && active < max_workers) {
		active++;
		waiting.shift()!();
	}
}

function release_worker() {
	active--;
	admit_scripts();
}

// As in Pi: agents share the workers, and scripts wait their turn. The wait
// ends in case every worker is held by a script that waits on another one.
function reserve_worker(signal: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		const settle = (done: () => void) => () => {
			clearTimeout(timer);
			signal.removeEventListener('abort', stop);
			const at = waiting.indexOf(grant);

			if (at >= 0) waiting.splice(at, 1);
			done();
		};

		const grant = settle(resolve);
		const stop = settle(() => reject(signal.reason));

		const timer = setTimeout(
			settle(() =>
				reject(
					new ToolFailure(
						`No codemode worker became free within ${worker_wait_ms / 1000} seconds. Other scripts hold all ${max_workers}. Try again after they finish.`,
					),
				),
			),
			worker_wait_ms,
		);

		signal.addEventListener('abort', stop, { once: true });
		waiting.push(grant);
		admit_scripts();
	});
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
					(image) =>
						`[image ${image.mime}: shown with the script's result]`,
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

	await reserve_worker(signal);
	// The sandbox releases the place when its worker exits, or this does if
	// none started.
	let reserved = true;

	let sandbox: CodemodeSandbox | undefined;

	try {
		sandbox = new CodemodeSandbox({
			...limits,
			acquireWorker() {
				reserved = false;

				return release_worker;
			},
			tools,
			globals: [describe_global(tools)],
		});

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
		await sandbox?.close();

		if (reserved) release_worker();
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
