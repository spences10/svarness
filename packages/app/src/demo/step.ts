import { error_text } from '@svarness/core';
import type { ReplyInput, ToolOutcome } from '@svarness/domain';
import type { create_workspace_tools } from '@svarness/local';
import { setTimeout as sleep } from 'node:timers/promises';
import {
	next_line,
	step_number,
	tour,
	type StepKey,
} from './tour.ts';

export type Say = (text: string) => Promise<void>;

export type Tools = Awaited<
	ReturnType<typeof create_workspace_tools>
>;

type Run<T> = (
	name: string,
	fn: () => Promise<T>,
	args?: Record<string, string>,
) => Promise<T>;

export type StepContext = {
	input: ReplyInput;
	tools: Tools;
	has_git: boolean;
	say: Say;
	think: (text: string, pause?: number) => Promise<void>;
	run: Run<string>;
	run_tool: Run<ToolOutcome>;
	head: () => Promise<void>;
	next: () => string;
	num: (key: StepKey) => number;
	unavailable: (what: string) => Promise<void>;
};

export type Step = (ctx: StepContext) => Promise<void>;

function demo_detail(args: Record<string, string>, output: string) {
	return {
		arguments: JSON.stringify(args),
		script: args.code,
		output,
	};
}

async function stream_demo(
	kind: 'text' | 'thinking',
	text: string,
	on_event: ReplyInput['on_event'],
	signal: AbortSignal,
) {
	for (const word of text.match(/\S+\s*/g) ?? []) {
		signal.throwIfAborted();
		on_event({ type: kind, delta: word });
		await sleep(8);
	}
}

async function demo_tool(
	call_id: string,
	on_event: ReplyInput['on_event'],
	name: string,
	run: () => Promise<ToolOutcome>,
	args?: Record<string, string>,
) {
	const started_at = Date.now();
	on_event({ type: 'tool_start', call_id, name });
	let result: ToolOutcome = { text: '', is_error: false };

	try {
		result = await run();

		return result;
	} catch (error) {
		result = { text: error_text(error), is_error: true };
		throw error;
	} finally {
		on_event({
			type: 'tool_end',
			call_id,
			name,
			started_at,
			ended_at: Date.now(),
			is_error: result.is_error,
			result_bytes: result.text.length,
			detail: args && demo_detail(args, result.text),
		});
	}
}

export function create_turns(tools: Tools, has_git: boolean) {
	let calls = 0;

	return (input: ReplyInput) => {
		const { signal, on_event } = input;

		const say: Say = (text) =>
			stream_demo('text', text, on_event, signal);

		const run_tool: Run<ToolOutcome> = (name, fn, args) =>
			demo_tool(`demo-${++calls}`, on_event, name, fn, args);

		const run: Run<string> = async (name, fn, args) => {
			const result = await run_tool(
				name,
				async () => ({ text: await fn(), is_error: false }),
				args,
			);

			return result.text;
		};

		function play(n: number) {
			const step = tour[n - 1];

			return step.play({
				input,
				tools,
				has_git,
				say,
				async think(text, pause = 0) {
					await stream_demo('thinking', text, on_event, signal);
					await sleep(pause);
				},
				run,
				run_tool,
				head: () =>
					say(`**Step ${n} of ${tour.length} · ${step.title}**\n\n`),
				next: () => next_line(n),
				num: step_number,
				unavailable: (what) =>
					say(
						`${what} is not available in this launch, so this step cannot run. ${next_line(n)}`,
					),
			});
		}

		return { say, run, run_tool, play };
	};
}
