import type { Mode, ReplyInput } from '@svarness/core';
import type { create_workspace_tools } from '@svarness/local';
import type { StepKey } from './tour.ts';

export type Say = (text: string) => Promise<void>;

export type Tools = Awaited<
	ReturnType<typeof create_workspace_tools>
>;

// What a tour step gets from the scripted model.
export type StepContext = {
	input: ReplyInput;
	tools: Tools;
	has_git: boolean;
	// A folder next to the project, for the guardrails step.
	outside: string;
	say: Say;
	// Streams reasoning, so the Thinking block shows. `pause` waits after it.
	think: (text: string, pause?: number) => Promise<void>;
	// One tool call, reported like the live model reports it.
	run: (name: string, fn: () => Promise<string>) => Promise<string>;
	// The step's heading line.
	head: () => Promise<void>;
	// The closing "Next: ..." line.
	next: () => string;
	// Where another step sits in the tour.
	num: (key: StepKey) => number;
	unavailable: (what: string) => Promise<void>;
	set_mode: (mode: Mode) => void;
};

export type Step = (ctx: StepContext) => Promise<void>;
