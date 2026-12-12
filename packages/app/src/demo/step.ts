import type { ReplyInput, ToolOutcome } from '@svarness/core';
import type { create_workspace_tools } from '@svarness/local';
import type { StepKey } from './tour.ts';

export type Say = (text: string) => Promise<void>;

export type Tools = Awaited<
	ReturnType<typeof create_workspace_tools>
>;

type DemoTool<T> = (name: string, fn: () => Promise<T>) => Promise<T>;

// What a tour step gets from the scripted model.
export type StepContext = {
	input: ReplyInput;
	tools: Tools;
	has_git: boolean;
	say: Say;
	// Streams reasoning, so the Thinking block shows. `pause` waits after it.
	think: (text: string, pause?: number) => Promise<void>;
	// One tool call, reported like the live model reports it.
	tool: DemoTool<ToolOutcome>;
	// Reads and widgets signal errors by throwing.
	run: DemoTool<string>;
	// The step's heading line.
	head: () => Promise<void>;
	// The closing "Next: ..." line.
	next: () => string;
	// Where another step sits in the tour.
	num: (key: StepKey) => number;
	unavailable: (what: string) => Promise<void>;
};

export type Step = (ctx: StepContext) => Promise<void>;
